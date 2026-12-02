import * as THREE from 'three';
import { vi } from 'vitest';
import { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import type { PlayerSystem } from '@/player/player_system.js';
import type { Viewport3D } from '@/viewports/core/viewport_3d.js';
import { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import type { VrSessionBackend } from '@/vr/session/vr_session_backend.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import { playerBallFakeLevel } from '../../player/ball/player_ball_fake_room.js';
import { vrTestTrackedSlot } from '../vr_tracked_hand_fixture.js';

/** A headset backend driven by the test: frames, the end and focus by hand. */
export class VrTestBackend implements VrSessionBackend {
  readonly kind = 'headset';
  readonly left = vrTestTrackedSlot('left');
  readonly right = vrTestTrackedSlot('right');
  frame: ((time: number) => void) | null = null;
  visibility: ((isVisible: boolean, isHidden: boolean) => void) | null = null;
  stalled: ((reason: string) => void) | null = null;
  isEndHanging = false;
  stopCount = 0;
  private readonly ended: (() => void)[] = [];
  private time = 0;

  /**
   * Creates a backend.
   *
   * @param gate Resolves when start may finish (an opening session).
   */
  constructor(private readonly gate: Promise<void> = Promise.resolve()) {}

  /** @inheritdoc */
  async start(rig: VrRig, frame: (time: number) => void): Promise<VrHandSlots> {
    await this.gate;
    this.frame = frame;
    rig.root.add(this.left.slot.grip, this.right.slot.grip);
    return new VrHandSlots(this.left.slot, this.right.slot);
  }

  /** @inheritdoc */
  posesUpdate(): void {}

  /** @inheritdoc */
  renderInFrame(): void {}

  /** @inheritdoc */
  renderAfterFrame(): void {}

  /** @inheritdoc */
  end(): Promise<void> {
    if (this.isEndHanging) return new Promise<void>(() => undefined);
    queueMicrotask(() => this.headsetEnd());
    return Promise.resolve();
  }

  /** @inheritdoc */
  onEnded(listener: () => void): void {
    this.ended.push(listener);
  }

  /** @inheritdoc */
  onStalled(listener: (reason: string) => void): void {
    this.stalled = listener;
  }

  /** @inheritdoc */
  onVisibility(listener: (isVisible: boolean, isHidden: boolean) => void): void {
    this.visibility = listener;
  }

  /** @inheritdoc */
  stop(): void {
    this.stopCount++;
    this.frame = null;
    this.visibility = null;
  }

  /** Ends the session from the headset side (the session's end event). */
  headsetEnd(): void {
    this.ended.splice(0).forEach((listener) => listener());
  }

  /**
   * Lets wall time pass without frames (a hidden session gets none).
   *
   * @param milliseconds Time passed.
   */
  idle(milliseconds: number): void {
    this.time += milliseconds;
  }

  /**
   * Runs headset frames.
   *
   * @param count Frames.
   */
  frames(count: number): void {
    for (let index = 0; index < count; index++) {
      this.time += 1000 / 72;
      this.frame?.(this.time);
    }
  }
}

/** Everything the editor lends a VR session, recorded for the tests. */
export interface VrTestDesktop {
  host: VrSystemHost;
  helpers: Set<THREE.Object3D>;
  status: ReturnType<typeof vi.fn<(message: string) => void>>;
  modalCancel: ReturnType<typeof vi.fn<() => boolean>>;
  driven: { begin: number; end: number };
  overlays: boolean[];
  budgets: (number | null)[];
  external: (unknown | null)[];
  camera: THREE.PerspectiveCamera;
  viewport: { flying: boolean; widget: boolean };
  targetWindow: Window;
  frameRequest: Window['requestAnimationFrame'];
}

/**
 * Builds a fake editor around a real collision level (Rapier must be loaded).
 *
 * @returns Desktop.
 */
export function vrTestDesktop(): VrTestDesktop {
  const world = new PlayerCollisionWorld();
  world.activate();
  world.setWorldRoot(playerBallFakeLevel());
  const camera = new THREE.PerspectiveCamera(60);
  camera.position.set(0, 3, 4);
  const frameRequest = ((): number => 1) as Window['requestAnimationFrame'];
  const targetWindow = {
    requestAnimationFrame: frameRequest,
    cancelAnimationFrame: () => undefined,
  } as unknown as Window;
  const desktop = vrTestDesktopParts(camera, targetWindow, frameRequest);
  desktop.host = vrTestHost(desktop, world);
  return desktop;
}

/**
 * Builds the records of a fake editor.
 *
 * @param camera Viewport camera.
 * @param targetWindow Window.
 * @param frameRequest The window's own frame request.
 * @returns Desktop without its host.
 */
function vrTestDesktopParts(
  camera: THREE.PerspectiveCamera,
  targetWindow: Window,
  frameRequest: Window['requestAnimationFrame'],
): VrTestDesktop {
  return {
    host: {} as VrSystemHost,
    helpers: new Set(),
    status: vi.fn<(message: string) => void>(),
    modalCancel: vi.fn<() => boolean>(() => false),
    driven: { begin: 0, end: 0 },
    overlays: [],
    budgets: [],
    external: [],
    camera,
    viewport: { flying: true, widget: true },
    targetWindow,
    frameRequest,
  };
}

/**
 * Builds the host of a fake editor.
 *
 * @param desktop Records.
 * @param world Collision level.
 * @returns Host.
 */
function vrTestHost(desktop: VrTestDesktop, world: PlayerCollisionWorld): VrSystemHost {
  const host: Partial<VrSystemHost> = {
    targetWindow: desktop.targetWindow,
    renderer: () => vrTestRenderer(),
    scene: () => new THREE.Scene(),
    helperAdd: (object) => desktop.helpers.add(object),
    helperRemove: (object) => desktop.helpers.delete(object),
    frameLoop: vrTestFrameLoop(desktop),
    playerSystem: () => vrTestPlayer(desktop, world),
    perspectiveViewport: () => vrTestViewport(desktop),
    showStatusMessage: desktop.status,
    desktopOverlaysShow: (isShown) => desktop.overlays.push(isShown),
    liveCsgBudgetSet: (budget) => desktop.budgets.push(budget),
    desktopModalCancel: desktop.modalCancel,
    clearColor: () => 0,
  };
  return host as VrSystemHost;
}

/**
 * Builds the play-mode system VR borrows the collision level and body from.
 *
 * @param desktop Records.
 * @param world Collision level.
 * @returns Player system.
 */
function vrTestPlayer(desktop: VrTestDesktop, world: PlayerCollisionWorld): PlayerSystem {
  const balls = { setFrozen: (isFrozen: boolean): boolean => isFrozen };
  return {
    getIsPlaying: () => false,
    getCollisionWorld: () => world,
    setExternalPlay: (play: unknown) => desktop.external.push(play),
    isNetworked: () => false,
    getBallSystem: () => balls,
  } as unknown as PlayerSystem;
}

/**
 * Builds a frame loop that draws each external frame at once.
 *
 * @param desktop Records.
 * @returns Frame loop.
 */
function vrTestFrameLoop(desktop: VrTestDesktop): VrSystemHost['frameLoop'] {
  return {
    externalDriverBegin: () => desktop.driven.begin++,
    externalDriverEnd: () => desktop.driven.end++,
    externalFrameStep: (external) => {
      external.viewport();
      external.render();
    },
  };
}

/**
 * Builds a renderer that compiles at once (parallel compilation).
 *
 * @returns Renderer.
 */
function vrTestRenderer(): THREE.WebGLRenderer {
  return {
    getContext: () => ({ getExtension: () => ({}) }),
    compileAsync: () => Promise.resolve(),
  } as unknown as THREE.WebGLRenderer;
}

/**
 * Builds the perspective viewport VR borrows.
 *
 * @param desktop Records.
 * @returns Viewport.
 */
function vrTestViewport(desktop: VrTestDesktop): Viewport3D {
  const state = desktop.viewport;
  return {
    getCamera: () => desktop.camera,
    getFlyingCameraEnabled: () => state.flying,
    setFlyingCameraEnabled: (enabled: boolean) => (state.flying = enabled),
    getCameraWidgetShown: () => state.widget,
    setCameraWidgetShown: (shown: boolean) => (state.widget = shown),
    syncFlyingCameraOrientation: () => undefined,
  } as unknown as Viewport3D;
}

/** A feature that draws one mesh and frees it when disposed. */
export class VrTestFeature implements VrFeature {
  readonly mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  updates = 0;
  resumes = 0;
  isDisposed = false;
  readonly steps: { deltaSeconds: number; nowSeconds: number }[] = [];

  /**
   * Adds the mesh to the session's helpers.
   *
   * @param helperAdd Adds to the session's helper layer.
   * @param helperRemove Removes from it.
   */
  constructor(
    helperAdd: (object: THREE.Object3D) => void,
    private readonly helperRemove: (object: THREE.Object3D) => void,
  ) {
    helperAdd(this.mesh);
  }

  /** @inheritdoc */
  update(context: VrFrameContext): void {
    this.updates++;
    this.steps.push({ deltaSeconds: context.deltaSeconds, nowSeconds: context.nowSeconds });
  }

  /** @inheritdoc */
  resume(): void {
    this.resumes++;
  }

  /** @inheritdoc */
  dispose(): void {
    this.isDisposed = true;
    this.helperRemove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/**
 * Records which geometries and materials under an object get disposed.
 *
 * @param root Object.
 * @returns Reports the ones still not disposed.
 */
export function vrTestDisposeWatch(root: THREE.Object3D): () => string[] {
  const live = new Map<THREE.EventDispatcher<{ dispose: object }>, string>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.geometry) return;
    live.set(mesh.geometry, `${object.name || object.type} geometry`);
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach((material) => live.set(material, `${object.name || object.type} material`));
  });
  live.forEach((_name, resource) => resource.addEventListener('dispose', () => live.delete(resource)));
  return () => [...live.values()];
}
