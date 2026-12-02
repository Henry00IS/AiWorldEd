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
import { vrXrHasLayersFeature, vrXrLayerReport, vrXrWithoutProjectionLayers } from './vr_xr_layer.js';
import { VrXrSessionProbe } from './vr_xr_session_probe.js';

/** A real headset: a WebXR session presented by the shared renderer. */
export class VrSessionBackendXr implements VrSessionBackend {
  readonly kind = 'headset';
  private readonly loop: VrXrFrameLoop;
  private readonly probe: VrXrSessionProbe;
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
    this.probe = new VrXrSessionProbe(session, crumbs, (message) => host.showStatusMessage(message));
    const onStall = (reason: string): void => this.stalled(reason);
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
   * Makes the context XR compatible and lets the renderer join the session
   * through a plain XRWebGLLayer, leaving a breadcrumb at each step.
   *
   * @param renderer Shared renderer.
   */
  private async sessionJoin(renderer: THREE.WebGLRenderer): Promise<void> {
    await this.contextPrepare(renderer.getContext());
    const scale = this.render.get().framebufferScale;
    renderer.xr.setReferenceSpaceType('local-floor');
    renderer.xr.setFramebufferScaleFactor(scale);
    const hasLayers = vrXrHasLayersFeature(this.session);
    this.crumbs.add(`renderer joining session (layers feature ${hasLayers ? 'granted' : 'not granted'})`);
    await vrXrWithoutProjectionLayers(() => renderer.xr.setSession(this.session));
    const space = renderer.xr.getReferenceSpace() ? 'local-floor space' : 'no reference space';
    this.crumbs.add(`renderer joined session: ${vrXrLayerReport(renderer, this.session, scale)}, ${space}`);
    this.loop.watchdogRestart();
  }

  /**
   * Reports a stalled session with what the browser did so far.
   *
   * @param reason Why the frame loop stalled.
   */
  private stalled(reason: string): void {
    this.crumbs.add(`at the stall: ${this.probe.summary()}`);
    this.stallListener?.(reason);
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
    this.probe.endRequested();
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
  onVisibility(listener: (isVisible: boolean, isHidden: boolean) => void): void {
    const onChange = (): void => {
      const state = this.session.visibilityState;
      listener(state === 'visible', state === 'hidden');
    };
    this.session.addEventListener('visibilitychange', onChange);
    this.visibilityUnbind = () => this.session.removeEventListener('visibilitychange', onChange);
  }

  /** @inheritdoc */
  inputSourcesLive(): readonly XRInputSource[] {
    return Array.from(this.session.inputSources ?? []);
  }

  /** @inheritdoc */
  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.visibilityUnbind?.();
    this.visibilityUnbind = null;
    this.stallListener = null;
    this.loop.stop();
    this.probe.detach();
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
