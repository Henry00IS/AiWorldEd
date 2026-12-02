import { vrFrameRender } from '@/vr/frame/vr_frame_render.js';
import { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import type { VrSessionBackend } from './vr_session_backend.js';
import { vrRenderRefreshApply, vrRenderSettings, type VrRenderSettings } from './vr_render_settings.js';

/** A real headset: a WebXR session presented by the shared renderer. */
export class VrSessionBackendXr implements VrSessionBackend {
  readonly kind = 'headset';

  /**
   * Wraps an opened session.
   *
   * @param host Editor host.
   * @param session Session.
   * @param render Headset render choices (foveation, resolution, refresh).
   */
  constructor(
    private readonly host: VrSystemHost,
    readonly session: XRSession,
    private readonly render: VrRenderSettings = vrRenderSettings,
  ) {}

  private unsubscribe: (() => void) | null = null;
  private visibilityUnbind: (() => void) | null = null;

  /** @inheritdoc */
  async start(rig: VrRig, frame: (time: number) => void): Promise<VrHandSlots> {
    const renderer = this.host.renderer();
    renderer.xr.setReferenceSpaceType('local-floor');
    renderer.xr.setFramebufferScaleFactor(this.render.get().framebufferScale);
    await renderer.xr.setSession(this.session);
    this.liveApply();
    this.unsubscribe = this.render.subscribe(() => this.liveApply());
    const slots = VrHandSlots.fromRenderer(renderer.xr, rig);
    renderer.setAnimationLoop(frame);
    return slots;
  }

  /** @inheritdoc */
  posesUpdate(rig: VrRig): void {
    rig.root.updateMatrixWorld(true);
    this.host.renderer().xr.updateCamera(rig.camera);
  }

  /** @inheritdoc */
  renderInFrame(rig: VrRig): void {
    vrFrameRender(this.host.renderer(), this.host.scene(), rig.camera, this.host.clearColor());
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
    this.host.renderer().setAnimationLoop(null);
  }

  /**
   * Applies the choices that can change mid-session: foveation and the refresh
   * rate (the eye buffer size waits for the next session).
   */
  private liveApply(): void {
    const choice = this.render.get();
    this.host.renderer().xr.setFoveation(choice.foveation);
    vrRenderRefreshApply(this.session, choice.refreshRate);
  }
}
