import * as THREE from 'three';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import { vrBreadcrumbs, type VrBreadcrumbs } from './vr_breadcrumbs.js';
import { vrBrowserCrumbs } from './vr_browser_info.js';
import { vrSessionFeaturesDescribe } from './vr_session_request.js';
import { vrSessionXrSystem } from './vr_session_support.js';
import { VR_XR_FRAME_MILESTONES, VR_XR_WATCHDOG_MILLISECONDS, type VrXrFrameLoopTimers } from './vr_xr_frame_loop.js';
import { vrXrLayerReport, vrXrWithoutProjectionLayers } from './vr_xr_layer.js';
import { VrXrSessionProbe } from './vr_xr_session_probe.js';

/**
 * How a safe start draws: "three" lets three.js draw the scene with nothing
 * else running, "raw" clears the headset view with plain WebGL (no three.js).
 */
export type VrSafeStartMode = 'three' | 'raw';

/** Session features of a safe start: no hand tracking, no bounds, no layers. */
export const VR_SAFE_SESSION_INIT: XRSessionInit = { optionalFeatures: ['local-floor'] };

/**
 * Eye buffer scale of a safe start (smaller than the headset's recommended
 * size).
 */
export const VR_SAFE_FRAMEBUFFER_SCALE = 0.75;

/** Real timers. */
const VR_SAFE_TIMERS: VrXrFrameLoopTimers = {
  set: (run, milliseconds) => setTimeout(run, milliseconds),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * A minimal headset session to find where a headset problem lies: no editor
 * runtime, workbench, warm-up, frame pump, hand tracking or layers; a smaller
 * plain XRWebGLLayer; the desktop loop paused. It leaves the same breadcrumbs.
 */
export class VrSafeStart {
  private session: XRSession | null = null;
  private probe: VrXrSessionProbe | null = null;
  private mode: VrSafeStartMode | null = null;
  private frameCount = 0;
  private readonly cleanups: (() => void)[] = [];
  private readonly listeners = new Set<() => void>();

  /**
   * Creates the safe start.
   *
   * @param host Editor host.
   * @param crumbs Start-up trail.
   * @param timers Timer functions.
   */
  constructor(
    private readonly host: VrSystemHost,
    private readonly crumbs: VrBreadcrumbs = vrBreadcrumbs,
    private readonly timers: VrXrFrameLoopTimers = VR_SAFE_TIMERS,
  ) {}

  /**
   * Returns the mode of the running safe session.
   *
   * @returns Mode, or null when none runs.
   */
  getMode(): VrSafeStartMode | null {
    return this.mode;
  }

  /**
   * Returns how many headset frames the safe session drew.
   *
   * @returns Count.
   */
  getFrameCount(): number {
    return this.frameCount;
  }

  /**
   * Listens for start and end.
   *
   * @param listener Called after each change.
   * @returns Stops listening.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Opens a safe session (call inside a click).
   *
   * @param mode How to draw.
   * @returns Resolves when running or failed.
   */
  async start(mode: VrSafeStartMode): Promise<void> {
    const xr = vrSessionXrSystem(this.host.targetWindow);
    if (this.session || !xr) return this.host.showStatusMessage('Safe VR start needs WebXR and no running session.');
    this.crumbs.begin(`safe VR start (${mode}): requesting immersive-vr session`);
    void vrBrowserCrumbs(this.crumbs);
    try {
      await this.run(await xr.requestSession('immersive-vr', VR_SAFE_SESSION_INIT), mode);
    } catch (error) {
      this.failed(error);
    }
  }

  /** Ends the safe session. */
  stop(): void {
    this.probe?.endRequested();
    void this.session?.end().catch(() => this.ended());
  }

  /**
   * Sets a granted session up and starts drawing.
   *
   * @param session Session.
   * @param mode How to draw.
   */
  private async run(session: XRSession, mode: VrSafeStartMode): Promise<void> {
    this.session = session;
    this.mode = mode;
    this.frameCount = 0;
    this.crumbs.add(`session granted (features: ${vrSessionFeaturesDescribe(session)})`);
    const probe = new VrXrSessionProbe(session, this.crumbs, (message) => this.host.showStatusMessage(message));
    this.probe = probe;
    session.addEventListener('end', () => this.ended(), { once: true });
    this.host.frameLoop.externalDriverBegin();
    this.cleanups.push(
      () => probe.detach(),
      () => this.host.frameLoop.externalDriverEnd(),
    );
    this.watchdogArm(session, probe);
    this.changed();
    await (mode === 'raw' ? this.rawRun(session) : this.threeRun(session));
  }

  /**
   * Lets three.js join the session through a plain XRWebGLLayer and draw the
   * scene every frame.
   *
   * @param session Session.
   */
  private async threeRun(session: XRSession): Promise<void> {
    const renderer = this.host.renderer();
    const space = vrSafeReferenceSpace(session);
    renderer.xr.setReferenceSpaceType(space);
    renderer.xr.setFramebufferScaleFactor(VR_SAFE_FRAMEBUFFER_SCALE);
    const camera = new THREE.PerspectiveCamera();
    renderer.xr.setAnimationLoop(() => this.threeFrame(renderer, camera));
    this.cleanups.push(() => renderer.xr.setAnimationLoop(null));
    this.crumbs.add('renderer joining session (plain XRWebGLLayer)');
    await vrXrWithoutProjectionLayers(() => renderer.xr.setSession(session));
    const report = vrXrLayerReport(renderer, session, VR_SAFE_FRAMEBUFFER_SCALE);
    this.crumbs.add(`renderer joined session: ${report}, ${space} space`);
  }

  /**
   * Draws the scene into the headset with three.js.
   *
   * @param renderer Renderer.
   * @param camera Stand-in camera (three.js uses the headset's).
   */
  private threeFrame(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    this.frameCountUp();
    renderer.xr.enabled = true;
    try {
      renderer.setScissorTest(false);
      renderer.setClearColor(this.host.clearColor(), 1);
      renderer.clear(true, true, true);
      renderer.render(this.host.scene(), camera);
    } catch (error) {
      if (this.frameCount === 1) this.crumbs.add(`safe frame failed: ${vrSafeMessage(error)}`);
    } finally {
      renderer.xr.enabled = false;
    }
  }

  /**
   * Clears a plain XRWebGLLayer every frame without three.js.
   *
   * @param session Session.
   */
  private async rawRun(session: XRSession): Promise<void> {
    const gl = this.host.renderer().getContext();
    this.crumbs.add('making WebGL context XR compatible');
    await gl.makeXRCompatible();
    const init = { antialias: false, depth: false, framebufferScaleFactor: VR_SAFE_FRAMEBUFFER_SCALE };
    const layer = new XRWebGLLayer(session, gl, init);
    session.updateRenderState({ baseLayer: layer });
    this.crumbs.add(`raw XRWebGLLayer ${layer.framebufferWidth}x${layer.framebufferHeight}, antialias off`);
    const tick: XRFrameRequestCallback = () => {
      if (this.session !== session) return;
      session.requestAnimationFrame(tick);
      this.rawFrameSafe(gl, layer);
    };
    session.requestAnimationFrame(tick);
  }

  /**
   * Clears the layer, reporting the first failure instead of throwing.
   *
   * @param gl Context.
   * @param layer Layer.
   */
  private rawFrameSafe(gl: WebGLRenderingContext | WebGL2RenderingContext, layer: XRWebGLLayer): void {
    try {
      this.rawFrame(gl, layer);
    } catch (error) {
      if (this.frameCount <= 1) this.crumbs.add(`raw frame failed: ${vrSafeMessage(error)}`);
    }
  }

  /**
   * Clears the layer to a slowly pulsing blue.
   *
   * @param gl Context.
   * @param layer Layer.
   */
  private rawFrame(gl: WebGLRenderingContext | WebGL2RenderingContext, layer: XRWebGLLayer): void {
    this.frameCountUp();
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    const pulse = (this.frameCount % 90) / 90;
    gl.clearColor(0.1, 0.25 + 0.4 * pulse, 0.6, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.host.renderer().resetState();
  }

  /** Counts a drawn frame and leaves milestone breadcrumbs. */
  private frameCountUp(): void {
    this.frameCount++;
    if (VR_XR_FRAME_MILESTONES.includes(this.frameCount)) this.crumbs.add(`safe headset frame ${this.frameCount}`);
  }

  /**
   * Ends the session when no frame was drawn in time; while the runtime hides
   * the session the check waits another period instead.
   *
   * @param session Session.
   * @param probe Its probe.
   */
  private watchdogArm(session: XRSession, probe: VrXrSessionProbe): void {
    const handle = this.timers.set(() => {
      if (this.session !== session || this.frameCount > 0) return;
      if (session.visibilityState === 'hidden') return this.watchdogArm(session, probe);
      this.crumbs.add(`stalled: no safe headset frame within ${VR_XR_WATCHDOG_MILLISECONDS / 1000} s`);
      this.crumbs.add(`at the stall: ${probe.summary()}`);
      this.stop();
    }, VR_XR_WATCHDOG_MILLISECONDS);
    this.cleanups.push(() => this.timers.clear(handle));
  }

  /** Cleans up after the session ended. */
  private ended(): void {
    if (!this.session) return;
    this.cleanups.splice(0).forEach((cleanup) => cleanup());
    this.crumbs.add(`safe session ended after ${this.frameCount} drawn frames`);
    this.host.showStatusMessage(`Safe VR start ended after ${this.frameCount} headset frames`);
    this.session = null;
    this.probe = null;
    this.mode = null;
    this.changed();
  }

  /**
   * Reports a failed safe start and ends what was opened.
   *
   * @param error What went wrong.
   */
  private failed(error: unknown): void {
    const message = `Safe VR start failed: ${vrSafeMessage(error)}`;
    this.crumbs.add(message);
    this.host.showStatusMessage(message);
    this.stop();
  }

  /** Tells the listeners something changed. */
  private changed(): void {
    this.listeners.forEach((listener) => listener());
  }
}

/**
 * Picks the reference space a safe session can use.
 *
 * @param session Session.
 * @returns Local-floor when granted, otherwise "local".
 */
export function vrSafeReferenceSpace(session: XRSession): XRReferenceSpaceType {
  const features = (session as XRSession & { enabledFeatures?: readonly string[] }).enabledFeatures;
  return features?.includes('local-floor') === true ? 'local-floor' : 'local';
}

/**
 * Turns a thrown value into a message.
 *
 * @param error Thrown value.
 * @returns Message.
 */
function vrSafeMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
