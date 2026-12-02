import type * as THREE from 'three';
import { vrBreadcrumbs, type VrBreadcrumbs } from './vr_breadcrumbs.js';

/**
 * Time a session gets to deliver and draw its first headset frame
 * (milliseconds).
 */
export const VR_XR_WATCHDOG_MILLISECONDS = 8000;

/**
 * Extra watchdog rounds allowed while headset frames arrive but none can be
 * drawn yet (no head pose while tracking starts).
 */
export const VR_XR_WATCHDOG_POSE_ROUNDS = 1;

/** Failing headset frames in a row that end the session. */
export const VR_XR_FRAME_ERROR_LIMIT = 90;

/** Drawn headset frame counts written to the breadcrumbs. */
export const VR_XR_FRAME_MILESTONES: readonly number[] = [1, 10, 100];

/** Timer functions the watchdog uses. */
export interface VrXrFrameLoopTimers {
  /** Starts a timer. */
  set(run: () => void, milliseconds: number): unknown;
  /** Stops a timer. */
  clear(handle: unknown): void;
}

/** Real timers. */
export const VR_XR_TIMERS: VrXrFrameLoopTimers = {
  set: (run, milliseconds) => setTimeout(run, milliseconds),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Wraps the editor's headset frame so every frame reaches the headset: a frame
 * the editor did not draw (still starting, or it threw) is cleared instead, a
 * throwing frame never stops the loop, and a watchdog stalls the session when
 * no frame was drawn in time. XR runtimes such as SteamVR show "This page isn't
 * responding" while the page submits no frames.
 */
export class VrXrFrameLoop {
  private frame: ((time: number) => void) | null = null;
  private target: THREE.WebGLRenderTarget | null = null;
  private isDrawn = false;
  private frameCount = 0;
  private submittedCount = 0;
  private drawnCount = 0;
  private errorStreak = 0;
  private watchdogHandle: unknown = null;
  private watchdogRounds = 0;
  private isStalled = false;
  private isListening = false;
  private readonly onVisibility = (): void => this.watchdogVisibility();
  readonly callback = (time: number): void => this.run(time);

  /**
   * Creates a loop.
   *
   * @param renderer Renderer that presents the session.
   * @param session Headset session.
   * @param clearColor Colour of frames the editor did not draw.
   * @param onStall Called once with the reason when the session must end.
   * @param crumbs Start-up trail.
   * @param timers Timer functions.
   */
  constructor(
    private readonly renderer: () => THREE.WebGLRenderer,
    private readonly session: XRSession,
    private readonly clearColor: () => number,
    private readonly onStall: (reason: string) => void,
    private readonly crumbs: VrBreadcrumbs = vrBreadcrumbs,
    private readonly timers: VrXrFrameLoopTimers = VR_XR_TIMERS,
  ) {}

  /**
   * Sets the editor's frame and starts the watchdog.
   *
   * @param frame Editor's headset frame.
   */
  start(frame: (time: number) => void): void {
    this.frame = frame;
    this.session.addEventListener('visibilitychange', this.onVisibility);
    this.isListening = true;
    this.watchdogArm();
  }

  /**
   * Gives the session a fresh watchdog period once the renderer joined it
   * (joining may switch the GPU, which takes a moment).
   */
  watchdogRestart(): void {
    this.watchdogStop();
    if (this.frame && this.submittedCount === 0) this.watchdogArm();
  }

  /** Stops the watchdog and forgets the editor's frame. */
  stop(): void {
    this.frame = null;
    this.watchdogStop();
    if (this.isListening) this.session.removeEventListener('visibilitychange', this.onVisibility);
    this.isListening = false;
  }

  /**
   * Counts watchdog time only while the session is shown: a hidden session (the
   * headset put down, SteamVR paused) gets no frames by design, so the timer
   * stops, and starts a fresh period once the session is shown again.
   */
  private watchdogVisibility(): void {
    this.watchdogStop();
    if (this.frame && this.submittedCount === 0) this.watchdogArm();
  }

  /**
   * Tells whether the runtime hides the session.
   *
   * @returns True while hidden.
   */
  private isHidden(): boolean {
    return this.session.visibilityState === 'hidden';
  }

  /** Stops the watchdog timer. */
  private watchdogStop(): void {
    if (this.watchdogHandle !== null) this.timers.clear(this.watchdogHandle);
    this.watchdogHandle = null;
  }

  /**
   * Binds the headset's render target again before the editor draws (other work
   * in the frame may have drawn elsewhere).
   *
   * @returns False when this frame has no headset target (no head pose).
   */
  targetBind(): boolean {
    if (!this.target) return false;
    this.renderer().setRenderTarget(this.target);
    return true;
  }

  /** Records that the editor drew this frame into the headset. */
  drawnMark(): void {
    this.isDrawn = true;
    this.drawnCount++;
    if (VR_XR_FRAME_MILESTONES.includes(this.drawnCount)) this.crumbs.add(`drawn headset frame ${this.drawnCount}`);
  }

  /**
   * Returns how many headset frames arrived.
   *
   * @returns Count.
   */
  getFrameCount(): number {
    return this.frameCount;
  }

  /**
   * Returns how many headset frames were drawn or cleared.
   *
   * @returns Count.
   */
  getSubmittedCount(): number {
    return this.submittedCount;
  }

  /**
   * Runs one headset frame.
   *
   * @param time Frame time in milliseconds.
   */
  private run(time: number): void {
    this.frameBegin();
    try {
      this.frame?.(time);
      this.errorStreak = 0;
    } catch (error) {
      this.frameFailed(error);
    }
    if (!this.isDrawn) this.blankDraw();
    if (this.isDrawn) this.submittedCount++;
  }

  /** Remembers the headset target three bound for this frame. */
  private frameBegin(): void {
    this.frameCount++;
    this.isDrawn = false;
    const bound = this.renderer().getRenderTarget() as
      (THREE.WebGLRenderTarget & { isXRRenderTarget?: boolean }) | null;
    this.target = bound?.isXRRenderTarget === true ? bound : null;
    if (this.frameCount !== 1) return;
    const pose = this.target ? '' : ', no head pose yet';
    this.crumbs.add(`first headset frame (${vrXrLayerDescribe(this.session)}${pose})`);
  }

  /** Clears a frame the editor did not draw, so the headset still gets it. */
  private blankDraw(): void {
    const renderer = this.renderer();
    try {
      if (this.target) vrXrTargetClear(renderer, this.target, this.clearColor());
      else if (!vrXrBaseLayerClear(renderer, this.session, this.clearColor())) return;
      this.isDrawn = true;
    } catch (error) {
      this.frameFailed(error);
    }
  }

  /**
   * Counts a failed frame; ends the session when frames keep failing.
   *
   * @param error What was thrown.
   */
  private frameFailed(error: unknown): void {
    this.errorStreak++;
    const message = error instanceof Error ? error.message : String(error);
    if (this.errorStreak === 1) {
      this.crumbs.add(`headset frame failed: ${message}`);
      console.error('VR headset frame failed', error);
    }
    if (this.errorStreak >= VR_XR_FRAME_ERROR_LIMIT) this.stall(`every headset frame fails: ${message}`);
  }

  /** Starts (or restarts) the watchdog timer. */
  private watchdogArm(): void {
    if (this.isHidden()) return;
    this.watchdogHandle = this.timers.set(() => this.watchdogCheck(), VR_XR_WATCHDOG_MILLISECONDS);
  }

  /** Stalls the session when no headset frame was drawn in time. */
  private watchdogCheck(): void {
    this.watchdogHandle = null;
    if (!this.frame || this.submittedCount > 0) return;
    const seconds = VR_XR_WATCHDOG_MILLISECONDS / 1000;
    if (this.frameCount === 0) return this.stall(`no headset frame within ${seconds} s`);
    this.watchdogRounds++;
    if (this.watchdogRounds > VR_XR_WATCHDOG_POSE_ROUNDS)
      return this.stall('headset frames arrive but none has a pose');
    this.crumbs.add(`${this.frameCount} headset frames without a head pose yet`);
    this.watchdogArm();
  }

  /**
   * Reports a stall once.
   *
   * @param reason Why the session must end.
   */
  private stall(reason: string): void {
    if (this.isStalled) return;
    this.isStalled = true;
    this.crumbs.add(`stalled: ${reason}`);
    this.onStall(reason);
  }
}

/**
 * Clears a headset render target.
 *
 * @param renderer Renderer.
 * @param target Headset target.
 * @param clearColor Colour.
 */
export function vrXrTargetClear(
  renderer: THREE.WebGLRenderer,
  target: THREE.WebGLRenderTarget,
  clearColor: number,
): void {
  renderer.setRenderTarget(target);
  try {
    renderer.setScissorTest(false);
    renderer.setClearColor(clearColor, 1);
    renderer.clear(true, true, true);
  } finally {
    renderer.setRenderTarget(null);
  }
}

/**
 * Clears the session's WebGL layer directly (frames without a head pose have no
 * three.js target), then hands the GL state back to three.js.
 *
 * @param renderer Renderer.
 * @param session Headset session.
 * @param clearColor Colour.
 * @returns False when the session has no WebGL layer to clear.
 */
export function vrXrBaseLayerClear(renderer: THREE.WebGLRenderer, session: XRSession, clearColor: number): boolean {
  const layer = session.renderState?.baseLayer;
  if (!layer?.framebuffer) return false;
  const gl = renderer.getContext();
  gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
  gl.disable(gl.SCISSOR_TEST);
  gl.colorMask(true, true, true, true);
  gl.depthMask(true);
  gl.stencilMask(0xff);
  gl.clearColor(((clearColor >> 16) & 255) / 255, ((clearColor >> 8) & 255) / 255, (clearColor & 255) / 255, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  renderer.resetState();
  return true;
}

/**
 * Names the layer a session presents through, for the breadcrumbs.
 *
 * @param session Headset session.
 * @returns Projection layer , "WebGL layer" or "no layer".
 */
export function vrXrLayerDescribe(session: XRSession): string {
  const state = (session.renderState ?? {}) as Partial<XRRenderState> & { layers?: readonly unknown[] };
  if (state.layers && state.layers.length > 0) return 'projection layer';
  return state.baseLayer ? 'WebGL layer' : 'no layer';
}
