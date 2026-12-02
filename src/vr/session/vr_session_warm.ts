import type * as THREE from 'three';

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

  /**
   * Creates a warm-up.
   *
   * @param host Renderer and scene.
   * @param helpers Group of everything VR draws (hidden while warming).
   * @param camera Headset camera.
   */
  constructor(
    private readonly host: VrSessionWarmHost,
    private readonly helpers: THREE.Group,
    private readonly camera: THREE.Camera,
  ) {}

  /**
   * Hides the VR objects and queues one object per distinct material.
   *
   * @returns Resolves once warmed and shown (or after the time limit).
   */
  begin(): Promise<void> {
    this.helpers.visible = false;
    this.queue = vrSessionWarmObjects(this.helpers);
    return new Promise<void>((resolve) => {
      this.finish = resolve;
      this.timer = setTimeout(() => this.done(), VR_SESSION_WARM_LIMIT_MS);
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

  /** Compiles the next objects; call inside the draw pass, before drawing. */
  step(): void {
    if (!this.finish) return;
    const renderer = this.host.renderer();
    const isParallel = renderer.getContext().getExtension('KHR_parallel_shader_compile') !== null;
    const count = isParallel ? this.queue.length : Math.min(1, this.queue.length);
    for (const object of this.queue.splice(0, count))
      this.pending.push(renderer.compileAsync(object, this.camera, this.host.scene()));
    if (this.queue.length === 0) void Promise.all(this.pending).then(() => this.done());
  }

  /** Shows the VR objects and resolves the warm-up (once). */
  done(): void {
    if (!this.finish) return;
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
