import type * as THREE from 'three';
import type { SolidCompileSlice } from '@/solid/algorithm/compile/solid_compile_slice.js';
import type { SolidModel } from '@/solid/model/solid_model.js';

/**
 * Runs the live CSG rebuild of a drag in budgeted steps, one animation frame at
 * a time, so no frame carries more than the budget of CSG work (one brush is
 * the smallest step). Used while VR drives the frames; the desktop keeps the
 * one-piece live rebuild.
 */
export class SolidLiveSlicer {
  private queue: SolidModel[] = [];
  private model: SolidModel | null = null;
  private slice: SolidCompileSlice | null = null;
  private updated: THREE.Mesh[] = [];
  private prepare: (model: SolidModel) => boolean = () => false;
  private done: ((updated: THREE.Mesh[]) => void) | null = null;
  private run = 0;

  /**
   * Creates the slicer.
   *
   * @param budgetMs CSG time per frame.
   * @param schedule Runs a callback on the next frame.
   */
  constructor(
    readonly budgetMs: number,
    private readonly schedule: (run: () => void) => void = (run) => requestAnimationFrame(run),
  ) {}

  /**
   * Starts rebuilding models; the first step runs now.
   *
   * @param models Models the drag affects.
   * @param prepare Pulls the drag into a model; false when it needs no rebuild.
   * @param done Gets the updated result meshes once every model finished.
   */
  start(models: SolidModel[], prepare: (model: SolidModel) => boolean, done: (updated: THREE.Mesh[]) => void): void {
    this.drain();
    this.queue = models;
    this.prepare = prepare;
    this.done = done;
    this.updated = [];
    this.run += 1;
    this.step(this.run);
  }

  /**
   * Tells whether a rebuild is under way.
   *
   * @returns True between start and done (or drain).
   */
  isRunning(): boolean {
    return this.done !== null;
  }

  /**
   * Finishes the model being compiled now and drops the rest, without calling
   * done (a commit follows).
   */
  drain(): void {
    const model = this.model;
    this.clear();
    model?.liveSliceDrain();
  }

  /**
   * Runs one frame's worth of work: one phase of one model (its compile setup,
   * a budget of brush compiles, or its remesh and assembly).
   *
   * @param run Run the step belongs to.
   */
  private step(run: number): void {
    if (run !== this.run || !this.isRunning()) return;
    try {
      this.advance(performance.now() + this.budgetMs);
    } catch (error) {
      this.finish();
      throw error;
    }
    if (this.isRunning()) this.schedule(() => this.step(run));
  }

  /**
   * Steps the current slice, or starts the next model, or finishes.
   *
   * @param deadline End of this frame's budget.
   */
  private advance(deadline: number): void {
    if (this.slice && !this.slice.isDone()) {
      this.slice.step(Math.max(0, deadline - performance.now()));
      return;
    }
    this.slice = null;
    const model = this.queue.shift();
    this.model = model ?? null;
    if (!model) return this.finish();
    if (!this.prepare(model)) return;
    this.slice = model.rebuildLiveSliced(() => this.updated.push(model.getResultMeshForSync()));
  }

  /** Reports the updated meshes and goes idle. */
  private finish(): void {
    const done = this.done;
    const updated = this.updated;
    this.clear();
    done?.(updated);
  }

  /** Forgets the running rebuild. */
  private clear(): void {
    this.run += 1;
    this.queue = [];
    this.model = null;
    this.slice = null;
    this.done = null;
    this.updated = [];
  }
}
