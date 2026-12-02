import type * as THREE from 'three';
import { vrBreadcrumbs, type VrBreadcrumbs } from './vr_breadcrumbs.js';

/** Longest wait for shader warm-up before showing VR anyway (ms). */
export const VR_SESSION_WARM_LIMIT_MS = 3000;

/** What the warm-up compiles with: the renderer and the scene being drawn. */
export interface VrSessionWarmHost {
  renderer: () => THREE.WebGLRenderer;
  scene: () => THREE.Scene;
}

/**
 * Compiles the shaders of everything VR draws before it is shown, from inside
 * the headset's draw pass, where the scene's lights (the viewport headlight
 * among them) are as they will be when it draws, so the programs match. With
 * parallel shader compilation it compiles everything at once without stalling;
 * without it, one object per frame, so no single frame takes the whole cost.
 */
export class VrSessionWarm {
  private queue: THREE.Object3D[] = [];
  private readonly pending: Promise<unknown>[] = [];
  private finish: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private total = 0;
  private isAllQueued = false;

  /**
   * Creates a warm-up.
   *
   * @param host Renderer and scene.
   * @param helpers Group of everything VR draws (hidden while warming).
   * @param camera Headset camera.
   * @param crumbs Start-up trail.
   */
  constructor(
    private readonly host: VrSessionWarmHost,
    private readonly helpers: THREE.Group,
    private readonly camera: THREE.Camera,
    private readonly crumbs: VrBreadcrumbs = vrBreadcrumbs,
  ) {}

  /**
   * Hides the VR objects and queues one object per distinct material.
   *
   * @returns Resolves once warmed and shown (or after the time limit).
   */
  begin(): Promise<void> {
    this.helpers.visible = false;
    this.queue = vrSessionWarmObjects(this.helpers);
    this.total = this.queue.length;
    this.isAllQueued = false;
    this.crumbs.add(`warm-up 0/${this.total}`);
    return new Promise<void>((resolve) => {
      this.finish = resolve;
      this.timer = setTimeout(() => this.done('gave up'), VR_SESSION_WARM_LIMIT_MS);
    });
  }

  /**
   * Tells whether a warm-up runs.
   *
   * @returns True while warming.
   */
  isWarming(): boolean {
    return this.finish !== null;
  }

  /**
   * Compiles the next objects; call inside the draw pass, before drawing. An
   * object that fails to compile is skipped, never retried every frame.
   */
  step(): void {
    if (!this.finish || this.isAllQueued) return;
    const renderer = this.host.renderer();
    const isParallel = renderer.getContext().getExtension('KHR_parallel_shader_compile') !== null;
    const count = isParallel ? this.queue.length : Math.min(1, this.queue.length);
    for (const object of this.queue.splice(0, count)) this.pending.push(this.compile(renderer, object));
    if (this.queue.length > 0) return;
    this.isAllQueued = true;
    void Promise.allSettled(this.pending).then(() => this.done('done'));
  }

  /**
   * Starts compiling one object.
   *
   * @param renderer Renderer.
   * @param object Object.
   * @returns Settles when compiled or failed.
   */
  private compile(renderer: THREE.WebGLRenderer, object: THREE.Object3D): Promise<unknown> {
    try {
      return renderer.compileAsync(object, this.camera, this.host.scene());
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Shows the VR objects and resolves the warm-up (once).
   *
   * @param outcome Breadcrumb word: "done", "gave up" or "stopped".
   */
  done(outcome = 'stopped'): void {
    if (!this.finish) return;
    this.crumbs.add(`warm-up ${outcome} ${this.total - this.queue.length}/${this.total}`);
    clearTimeout(this.timer);
    this.helpers.visible = true;
    this.queue = [];
    this.pending.length = 0;
    const finish = this.finish;
    this.finish = null;
    finish();
  }
}

/**
 * Picks one drawable object per distinct material under a group (hidden ones
 * too: the bench and keyboard start hidden).
 *
 * @param root Group.
 * @returns Objects.
 */
export function vrSessionWarmObjects(root: THREE.Object3D): THREE.Object3D[] {
  const seen = new Set<THREE.Material>();
  const objects: THREE.Object3D[] = [];
  root.traverse((object) => {
    const material = (object as THREE.Object3D & { material?: THREE.Material | THREE.Material[] }).material;
    const list = Array.isArray(material) ? material : material ? [material] : [];
    if (list.length === 0 || list.every((each) => seen.has(each))) return;
    list.forEach((each) => seen.add(each));
    objects.push(object);
  });
  return objects;
}
