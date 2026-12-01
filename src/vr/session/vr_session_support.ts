/** Outcome of checking whether this page can open a VR session. */
export type VrSupportState = 'supported' | 'no_webxr' | 'insecure' | 'unsupported' | 'error';

/** What the VR availability check found, with a line to show the user. */
export interface VrSupportReport {
  state: VrSupportState;
  message: string;
}

/** The part of navigator.xr the availability check uses. */
export interface VrSupportXrSystem {
  isSessionSupported(mode: 'immersive-vr'): Promise<boolean>;
}

/** Messages shown for each availability state. */
export const VR_SUPPORT_MESSAGES: Readonly<Record<VrSupportState, string>> = {
  supported: 'Ready: a VR headset answered (immersive-vr supported).',
  no_webxr:
    'This browser or webview has no WebXR (navigator.xr is missing). The desktop app uses the system webview, which does not offer WebXR; open the editor in Chrome or Edge with a PC VR runtime (SteamVR, Meta Quest Link), or in the Meta Quest Browser.',
  insecure: 'WebXR needs a secure page: open the editor over HTTPS or from localhost.',
  unsupported:
    'WebXR is available, but no VR headset or runtime answered. Start SteamVR or Meta Quest Link, then check again.',
  error: 'Asking the browser for VR support failed.',
};

/**
 * Builds a report for a state.
 *
 * @param state Availability state.
 * @returns Report with its message.
 */
export function vrSupportReport(state: VrSupportState): VrSupportReport {
  return { state, message: VR_SUPPORT_MESSAGES[state] };
}

/**
 * Asks the browser whether an immersive VR session can be opened.
 *
 * @param xr The navigator's XR system, or undefined when it has none.
 * @param isSecureContext Whether the page is a secure context.
 * @returns Report.
 */
export async function vrSessionSupportCheck(
  xr: VrSupportXrSystem | undefined,
  isSecureContext: boolean,
): Promise<VrSupportReport> {
  if (!xr) return vrSupportReport(isSecureContext ? 'no_webxr' : 'insecure');
  try {
    const supported = await xr.isSessionSupported('immersive-vr');
    return vrSupportReport(supported ? 'supported' : 'unsupported');
  } catch {
    return vrSupportReport('error');
  }
}

/**
 * Returns the window's XR system, if the browser has one.
 *
 * @param targetWindow Window.
 * @returns XR system, or undefined.
 */
export function vrSessionXrSystem(targetWindow: Window): XRSystem | undefined {
  return (targetWindow.navigator as Navigator & { xr?: XRSystem }).xr;
}
