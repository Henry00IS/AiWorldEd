/** Features asked for when opening the VR session. */
export const VR_SESSION_INIT: XRSessionInit = {
  requiredFeatures: ['local-floor'],
  optionalFeatures: ['hand-tracking', 'bounded-floor', 'layers'],
};

/**
 * Opens an immersive VR session (must run inside a user gesture such as a
 * button click).
 *
 * @param xr The navigator's XR system.
 * @returns The session.
 */
export async function vrSessionRequest(xr: XRSystem): Promise<XRSession> {
  return xr.requestSession('immersive-vr', VR_SESSION_INIT);
}
