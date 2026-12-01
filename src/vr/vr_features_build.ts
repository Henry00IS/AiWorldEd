import type { VrSessionRuntime } from '@/vr/session/vr_session_runtime.js';
import type { VrFeature } from '@/vr/vr_feature.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';

/**
 * Builds every VR feature of a starting session, in update order.
 *
 * @param runtime Session runtime.
 * @param host Editor host.
 * @returns Features.
 */
export function vrFeaturesBuild(runtime: VrSessionRuntime, host: VrSystemHost): readonly VrFeature[] {
  void runtime;
  void host;
  return [];
}
