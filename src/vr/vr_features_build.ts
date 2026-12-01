import { VrGrappleFeature } from '@/vr/grapple/vr_grapple_feature.js';
import { VrKeyboardFeature } from '@/vr/keyboard/vr_keyboard_feature.js';
import { VrPointerFeature } from '@/vr/pointer/vr_pointer_feature.js';
import { vrPointerSurfaceViewport } from '@/vr/pointer/vr_pointer_surface_viewport.js';
import type { VrSessionRuntime } from '@/vr/session/vr_session_runtime.js';
import { VrToyFeature } from '@/vr/toys/vr_toy_feature.js';
import type { VrFeature } from '@/vr/vr_feature.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';

/**
 * Builds every VR feature of a starting session, in update order (a feature
 * earlier in the list gets the first claim on a hand's select and grab).
 *
 * @param runtime Session runtime.
 * @param host Editor host.
 * @returns Features.
 */
export function vrFeaturesBuild(runtime: VrSessionRuntime, host: VrSystemHost): readonly VrFeature[] {
  void host;
  const balls = runtime.player.getBallSystem();
  const world = runtime.player.getCollisionWorld();
  const pointer = new VrPointerFeature(
    {
      surface: vrPointerSurfaceViewport(runtime.lease),
      claimCamera: () => {
        runtime.isCameraPlacedByFeature = true;
      },
      isTeleportAiming: () => runtime.locomotion.getIsTeleportAiming(),
    },
    runtime.layer,
  );
  return [
    new VrKeyboardFeature(balls, runtime.locomotion),
    pointer,
    new VrGrappleFeature(world, runtime.locomotion.body, runtime.layer, balls),
    new VrToyFeature(balls, runtime.layer),
  ];
}
