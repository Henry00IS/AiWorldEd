import type * as THREE from 'three';

/**
 * The XRWebGLBinding member whose presence makes three.js pick projection
 * layers.
 */
const VR_XR_PROJECTION_LAYER_MEMBER = 'createProjectionLayer';

/**
 * Tells whether a session was granted the WebXR Layers feature.
 *
 * @param session Headset session.
 * @returns True when "layers" is among the enabled features.
 */
export function vrXrHasLayersFeature(session: XRSession): boolean {
  const features = (session as XRSession & { enabledFeatures?: readonly string[] }).enabledFeatures;
  return features?.includes('layers') === true;
}

/**
 * Runs work (the renderer joining a session) while three.js cannot see the
 * WebXR Layers API, so it creates a plain XRWebGLLayer. three.js r185 picks a
 * projection layer whenever the browser has the API, even for sessions that
 * were not granted "layers"; such a session may never get frames.
 *
 * @param run Work.
 * @returns The work's result.
 */
export async function vrXrWithoutProjectionLayers<T>(run: () => Promise<T>): Promise<T> {
  const prototype = typeof XRWebGLBinding === 'undefined' ? null : (XRWebGLBinding.prototype as object);
  const descriptor = prototype ? vrXrMemberDescriptor(prototype) : null;
  if (!prototype || !descriptor) return run();
  Reflect.deleteProperty(prototype, VR_XR_PROJECTION_LAYER_MEMBER);
  try {
    return await run();
  } finally {
    Object.defineProperty(prototype, VR_XR_PROJECTION_LAYER_MEMBER, descriptor);
  }
}

/**
 * Finds the projection layer member on the binding's prototype.
 *
 * @param prototype XRWebGLBinding prototype.
 * @returns Its descriptor when it can be hidden, or null.
 */
function vrXrMemberDescriptor(prototype: object): PropertyDescriptor | null {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, VR_XR_PROJECTION_LAYER_MEMBER);
  return descriptor?.configurable === true ? descriptor : null;
}

/**
 * Describes the layer three.js created for a session, for the breadcrumbs.
 *
 * @param renderer Renderer that joined the session.
 * @param session Session.
 * @param requestedScale Framebuffer scale asked for.
 * @returns Layer kind, size, antialiasing and scales.
 */
export function vrXrLayerReport(renderer: THREE.WebGLRenderer, session: XRSession, requestedScale: number): string {
  const layer = renderer.xr.getBaseLayer() as
    (Partial<XRWebGLLayer> & { textureWidth?: number; textureHeight?: number }) | null;
  const isWebGlLayer = typeof XRWebGLLayer !== 'undefined' && layer instanceof XRWebGLLayer;
  const kind = isWebGlLayer ? 'XRWebGLLayer' : layer ? 'XRProjectionLayer' : 'no layer';
  const width = layer?.framebufferWidth ?? layer?.textureWidth ?? 0;
  const height = layer?.framebufferHeight ?? layer?.textureHeight ?? 0;
  const antialias = isWebGlLayer ? `, antialias ${layer?.antialias === true ? 'on' : 'off'}` : '';
  return `${kind} ${width}x${height}${antialias}, scale asked ${requestedScale}, native ${vrXrNativeScale(session)}`;
}

/**
 * Returns the scale that gives one framebuffer pixel per display pixel.
 *
 * @param session Session.
 * @returns Scale rounded to two decimals, or "unknown".
 */
function vrXrNativeScale(session: XRSession): string {
  try {
    if (typeof XRWebGLLayer === 'undefined') return 'unknown';
    return XRWebGLLayer.getNativeFramebufferScaleFactor(session).toFixed(2);
  } catch {
    return 'unknown';
  }
}
