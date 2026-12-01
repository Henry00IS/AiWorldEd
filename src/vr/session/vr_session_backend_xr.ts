import { vrFrameRender } from '@/vr/frame/vr_frame_render.js';
import { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import type { VrSessionBackend } from './vr_session_backend.js';

/** A real headset: a WebXR session presented by the shared renderer. */
export class VrSessionBackendXr implements VrSessionBackend {
  readonly kind = 'headset';

  /**
   * Wraps an opened session.
   *
   * @param host Editor host.
   * @param session Session.
   */
  constructor(
    private readonly host: VrSystemHost,
    readonly session: XRSession,
  ) {}

  /** @inheritdoc */
  async start(rig: VrRig, frame: (time: number) => void): Promise<VrHandSlots> {
    const renderer = this.host.renderer();
    renderer.xr.setReferenceSpaceType('local-floor');
    await renderer.xr.setSession(this.session);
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
  stop(): void {
    this.host.renderer().setAnimationLoop(null);
  }
}
