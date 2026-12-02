import type * as THREE from 'three';
import type { SolidCompileSlice } from '@/solid/algorithm/compile/solid_compile_slice.js';
import type { SolidModel } from '@/solid/model/solid_model.js';

/**
 * Runs the live CSG rebuild of a drag in budgeted steps, one animation frame at
 * a time, so no frame carries more than the budget of CSG work (one brush is
 * the smallest step). Used while VR drives the frames; the desktop keeps the
 * one-piece live rebuild. The release compile of a commit runs the same way;
 * unlike a live rebuild it is never dropped: draining finishes every model and
 * still reports done.
 */
export class SolidLiveSlicer {
  private queue: SolidModel[] = [];
  private model: SolidModel | null = null;
  private slice: SolidCompileSlice | null = null;
  private updated: THREE.Mesh[] = [];
  private prepare: (model: SolidModel) => boolean = () => false;
  private done: ((updated: THREE.Mesh[]) => void) | null = null;
  private isRelease = false;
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
   * @param isRelease Release compile of a commit instead of a live rebuild.
   */
  start(
    models: SolidModel[],
    prepare: (model: SolidModel) => boolean,
    done: (updated: THREE.Mesh[]) => void,
    isRelease = false,
  ): void {
    this.drain();
    this.queue = [...models];
    this.prepare = prepare;
    this.done = done;
    this.isRelease = isRelease;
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
   * Finishes the model being compiled now. A live rebuild drops the rest
   * without calling done (a commit follows); a release compile finishes every
   * model and reports done.
   */
  drain(): void {
    const model = this.model;
    const rest = this.queue;
    const prepare = this.prepare;
    const done = this.isRelease ? this.done : null;
    const updated = this.updated;
    const isRelease = this.isRelease;
    this.clear();
    model?.liveSliceDrain();
    if (!done) return;
    for (const next of rest) if (prepare(next)) this.begin(next, isRelease, updated)?.drain();
    done(updated);
  }

  /**
   * Starts one model's sliced compile.
   *
   * @param model Model.
   * @param isRelease Release compile instead of a live rebuild.
   * @param updated Receives the model's result mesh once it is final.
   * @returns The slice, or null when it already finished.
   */
  private begin(model: SolidModel, isRelease: boolean, updated: THREE.Mesh[]): SolidCompileSlice | null {
    const report = (): void => void updated.push(model.getResultMeshForSync());
    return isRelease ? model.finalizeAfterInteractiveEditSliced(report) : model.rebuildLiveSliced(report);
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
    this.slice = this.begin(model, this.isRelease, this.updated);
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
    this.isRelease = false;
    this.updated = [];
  }
}
