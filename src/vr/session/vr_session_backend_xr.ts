import type * as THREE from 'three';
import { vrFrameRender } from '@/vr/frame/vr_frame_render.js';
import { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import { webglXrReadySet } from '@/viewports/webgl/webgl_xr_ready.js';
import type { VrSessionBackend } from './vr_session_backend.js';
import { vrBreadcrumbs, type VrBreadcrumbs } from './vr_breadcrumbs.js';
import { vrRenderRefreshApply, vrRenderSettings, type VrRenderSettings } from './vr_render_settings.js';
import { VrXrFrameLoop } from './vr_xr_frame_loop.js';

/** A real headset: a WebXR session presented by the shared renderer. */
export class VrSessionBackendXr implements VrSessionBackend {
  readonly kind = 'headset';
  private readonly loop: VrXrFrameLoop;
  private unsubscribe: (() => void) | null = null;
  private visibilityUnbind: (() => void) | null = null;
  private stallListener: ((reason: string) => void) | null = null;

  /**
   * Wraps an opened session.
   *
   * @param host Editor host.
   * @param session Session.
   * @param render Headset render choices (foveation, resolution, refresh).
   * @param crumbs Start-up trail.
   */
  constructor(
    private readonly host: VrSystemHost,
    readonly session: XRSession,
    private readonly render: VrRenderSettings = vrRenderSettings,
    private readonly crumbs: VrBreadcrumbs = vrBreadcrumbs,
  ) {
    const onStall = (reason: string): void => this.stallListener?.(reason);
    this.loop = new VrXrFrameLoop(
      () => host.renderer(),
      session,
      () => host.clearColor(),
      onStall,
      crumbs,
    );
  }

  /**
   * Builds the hand slots and sets the headset frame loop before the renderer
   * joins the session, so the first input sources and frames are not missed.
   *
   * @inheritdoc
   */
  async start(rig: VrRig, frame: (time: number) => void): Promise<VrHandSlots> {
    const renderer = this.host.renderer();
    const slots = VrHandSlots.fromRenderer(renderer.xr, rig);
    this.loop.start(frame);
    renderer.xr.setAnimationLoop(this.loop.callback);
    try {
      await this.sessionJoin(renderer);
    } catch (error) {
      slots.dispose();
      throw error;
    }
    this.liveApply();
    this.unsubscribe = this.render.subscribe(() => this.liveApply());
    return slots;
  }

  /**
   * Makes the context XR compatible and lets the renderer join the session,
   * leaving a breadcrumb at each step.
   *
   * @param renderer Shared renderer.
   */
  private async sessionJoin(renderer: THREE.WebGLRenderer): Promise<void> {
    await this.contextPrepare(renderer.getContext());
    renderer.xr.setReferenceSpaceType('local-floor');
    renderer.xr.setFramebufferScaleFactor(this.render.get().framebufferScale);
    this.crumbs.add('renderer joining session (layer, reference space)');
    await renderer.xr.setSession(this.session);
    this.crumbs.add(`renderer joined session: ${vrSessionBackendXrDescribe(renderer)}`);
    this.loop.watchdogRestart();
  }

  /**
   * Makes the WebGL context XR compatible when the page did not create it so,
   * and turns the "VR-ready view" on for the next page load.
   *
   * @param gl Shared context.
   */
  private async contextPrepare(gl: WebGLRenderingContext | WebGL2RenderingContext): Promise<void> {
    const isReady = gl.getContextAttributes()?.xrCompatible === true;
    this.crumbs.add(`view XR-ready since page load: ${isReady ? 'yes' : 'no'}`);
    if (isReady) return;
    webglXrReadySet(true);
    this.crumbs.add('making WebGL context XR compatible');
    await gl.makeXRCompatible();
    this.crumbs.add('WebGL context XR compatible');
  }

  /** @inheritdoc */
  posesUpdate(rig: VrRig): void {
    rig.root.updateMatrixWorld(true);
    this.host.renderer().xr.updateCamera(rig.camera);
  }

  /** @inheritdoc */
  renderInFrame(rig: VrRig): void {
    if (!this.loop.targetBind()) return;
    vrFrameRender(this.host.renderer(), this.host.scene(), rig.camera, this.host.clearColor());
    this.loop.drawnMark();
  }

  /** @inheritdoc */
  renderAfterFrame(): void {}

  /** @inheritdoc */
  end(): Promise<void> {
    return this.session.end();
  }

  /** @inheritdoc */
  onEnded(listener: () => void): void {
    this.session.addEventListener('end', listener, { once: true });
  }

  /** @inheritdoc */
  onStalled(listener: (reason: string) => void): void {
    this.stallListener = listener;
  }

  /** @inheritdoc */
  onVisibility(listener: (isVisible: boolean) => void): void {
    const onChange = (): void => listener(this.session.visibilityState === 'visible');
    this.session.addEventListener('visibilitychange', onChange);
    this.visibilityUnbind = () => this.session.removeEventListener('visibilitychange', onChange);
  }

  /** @inheritdoc */
  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.visibilityUnbind?.();
    this.visibilityUnbind = null;
    this.stallListener = null;
    this.loop.stop();
    this.host.renderer().xr.setAnimationLoop(null);
  }

  /**
   * Applies the choices that can change mid-session: foveation and the refresh
   * rate (the eye buffer size waits for the next session). A runtime that
   * refuses them keeps running with its defaults.
   */
  private liveApply(): void {
    const choice = this.render.get();
    try {
      this.host.renderer().xr.setFoveation(choice.foveation);
      vrRenderRefreshApply(this.session, choice.refreshRate);
    } catch (error) {
      this.crumbs.add(`render settings not applied: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/**
 * Describes how the renderer presents a session, for the breadcrumbs (the layer
 * itself is described with the first frame, once the runtime applied it).
 *
 * @param renderer Shared renderer.
 * @returns Eye buffer size and reference space.
 */
export function vrSessionBackendXrDescribe(renderer: THREE.WebGLRenderer): string {
  const base = renderer.xr.getBaseLayer() as Partial<
    XRWebGLLayer & { textureWidth: number; textureHeight: number }
  > | null;
  const width = base?.framebufferWidth ?? base?.textureWidth ?? 0;
  const height = base?.framebufferHeight ?? base?.textureHeight ?? 0;
  const space = renderer.xr.getReferenceSpace() ? 'local-floor space' : 'no reference space';
  return `eye buffer ${width}x${height}, ${space}`;
}
