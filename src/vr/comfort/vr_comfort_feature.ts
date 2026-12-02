import type * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrLocomotion } from '@/vr/locomotion/vr_locomotion.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import type { VrComfortSettings } from './vr_comfort_settings.js';
import { VR_COMFORT_VIGNETTE_LAYERS, VrComfortVignette, vrComfortVignetteTarget } from './vr_comfort_vignette.js';

/** Share of vertical speed (falls, grapple pulls) the vignette reacts to. */
const VR_COMFORT_VERTICAL_SHARE = 0.5;

/**
 * Comfort options while moving artificially. With the vignette on, the view
 * narrows as the body's stick or grapple speed rises; walking in the play space
 * never triggers it (room steps are not body velocity). Also hands the stick
 * direction choice (head or hand) to the locomotion.
 */
export class VrComfortFeature implements VrFeature {
  private readonly vignette: VrComfortVignette;

  /**
   * Creates the feature.
   *
   * @param locomotion Locomotion (body speed, stick direction).
   * @param layer Helper layer.
   * @param settings Comfort settings.
   * @param camera Headset camera (sees the vignette layers in the simulator).
   */
  constructor(
    private readonly locomotion: VrLocomotion,
    layer: PlayerHelperLayer,
    private readonly settings: VrComfortSettings,
    private readonly camera: THREE.Camera,
  ) {
    this.vignette = new VrComfortVignette(layer);
    VR_COMFORT_VIGNETTE_LAYERS.forEach((each) => camera.layers.enable(each));
  }

  /** @inheritdoc */
  update(context: VrFrameContext): void {
    this.locomotion.moveDirectionSet(this.settings.getMoveDirection());
    const target = this.settings.isVignetteOn() ? vrComfortVignetteTarget(this.artificialSpeed()) : 0;
    this.vignette.update(target, context.deltaSeconds);
  }

  /**
   * Returns the body's artificial speed (vertical counts half).
   *
   * @returns Meters per second.
   */
  private artificialSpeed(): number {
    const velocity = this.locomotion.body.getBodyMotion().velocity;
    return Math.hypot(velocity.x, velocity.z, velocity.y * VR_COMFORT_VERTICAL_SHARE);
  }

  /**
   * Returns how far the vignette is closed.
   *
   * @returns 0 (open) to 1.
   */
  getVignetteStrength(): number {
    return this.vignette.getStrength();
  }

  /** @inheritdoc */
  dispose(): void {
    VR_COMFORT_VIGNETTE_LAYERS.forEach((each) => this.camera.layers.disable(each));
    this.vignette.dispose();
  }
}
