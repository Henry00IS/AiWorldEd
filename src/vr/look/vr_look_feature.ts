import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import { vrLookViewSet } from './vr_look_shade.js';

/**
 * Keeps the look shading's view-space light directions in step with the headset
 * each frame (two direction transforms, nothing per pixel).
 */
export class VrLookFeature implements VrFeature {
  /** @inheritdoc */
  update(context: VrFrameContext): void {
    vrLookViewSet(context.rig.camera);
  }

  /** @inheritdoc */
  dispose(): void {}
}
