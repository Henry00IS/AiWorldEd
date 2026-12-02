import { vrBreadcrumbs, type VrBreadcrumbs } from './vr_breadcrumbs.js';
import { vrBrowserCrumbs } from './vr_browser_info.js';

/** Features asked for when opening the VR session. */
export const VR_SESSION_INIT: XRSessionInit = {
  requiredFeatures: ['local-floor'],
  optionalFeatures: ['hand-tracking', 'bounded-floor'],
};

/**
 * Opens an immersive VR session (must run inside a user gesture such as a
 * button click).
 *
 * Starts a new breadcrumb trail.
 *
 * @param xr The navigator's XR system.
 * @param crumbs Start-up trail.
 * @returns The session.
 */
export async function vrSessionRequest(xr: XRSystem, crumbs: VrBreadcrumbs = vrBreadcrumbs): Promise<XRSession> {
  crumbs.begin('requesting immersive-vr session');
  void vrBrowserCrumbs(crumbs);
  const session = await xr.requestSession('immersive-vr', VR_SESSION_INIT);
  crumbs.add(`session granted (features: ${vrSessionFeaturesDescribe(session)})`);
  return session;
}

/**
 * Lists the features a session enabled, for the breadcrumbs.
 *
 * @param session Session.
 * @returns Comma-separated features, or "not reported".
 */
export function vrSessionFeaturesDescribe(session: XRSession): string {
  const features = (session as XRSession & { enabledFeatures?: readonly string[] }).enabledFeatures;
  return features ? [...features].join(', ') : 'not reported';
}
