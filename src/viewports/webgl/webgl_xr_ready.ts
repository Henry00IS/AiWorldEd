import type * as THREE from 'three';
import { EDITOR_STORAGE_KEY_PREFIX } from '@/settings/storage/clear_editor_storage.js';

/** Storage key of the "VR-ready view" choice ("on" or "off"). */
export const WEBGL_XR_READY_KEY = `${EDITOR_STORAGE_KEY_PREFIX}webgl.xrReady`;

/**
 * Reports whether the editor view should be created ready for a headset
 * (`xrCompatible`). Off by default: on some PCs an XR-ready context wakes the
 * VR runtime (SteamVR) as soon as the editor opens.
 *
 * @param storage Where the choice is kept.
 * @returns True when the choice is on.
 */
export function webglXrReadyIsOn(storage: Storage | null = webglXrReadyStorage()): boolean {
  try {
    return storage?.getItem(WEBGL_XR_READY_KEY) === 'on';
  } catch {
    return false;
  }
}

/**
 * Stores the "VR-ready view" choice. It applies from the next page load.
 *
 * @param isOn New choice.
 * @param storage Where the choice is kept.
 */
export function webglXrReadySet(isOn: boolean, storage: Storage | null = webglXrReadyStorage()): void {
  try {
    storage?.setItem(WEBGL_XR_READY_KEY, isOn ? 'on' : 'off');
  } catch {
    return;
  }
}

/**
 * Adds an XR-ready WebGL 2 context to renderer settings when the choice is on
 * and the browser has WebXR, so entering VR skips the late `makeXRCompatible()`
 * switch that can stall PC VR runtimes.
 *
 * @param parameters Renderer settings with the canvas to draw on.
 * @param isOn Whether the choice is on.
 * @returns Settings, with a context when one was made.
 */
export function webglXrReadyApply(
  parameters: THREE.WebGLRendererParameters,
  isOn: boolean = webglXrReadyIsOn(),
): THREE.WebGLRendererParameters {
  const canvas = parameters.canvas;
  if (!isOn || !webglXrReadyIsHtmlCanvas(canvas) || typeof navigator === 'undefined' || !('xr' in navigator))
    return parameters;
  const context = webglXrReadyContext(canvas, parameters);
  return context ? { ...parameters, context: context as unknown as WebGLRenderingContext } : parameters;
}

/**
 * Creates the WebGL 2 context Three.js would create, plus `xrCompatible`.
 *
 * @param canvas Canvas to draw on.
 * @param parameters Renderer settings.
 * @returns Context, or null when the browser refuses one.
 */
export function webglXrReadyContext(
  canvas: HTMLCanvasElement,
  parameters: THREE.WebGLRendererParameters,
): WebGL2RenderingContext | null {
  const attributes: WebGLContextAttributes = {
    alpha: true,
    depth: parameters.depth ?? true,
    stencil: parameters.stencil ?? false,
    antialias: parameters.antialias ?? false,
    premultipliedAlpha: parameters.premultipliedAlpha ?? true,
    preserveDrawingBuffer: parameters.preserveDrawingBuffer ?? false,
    powerPreference: parameters.powerPreference ?? 'default',
    failIfMajorPerformanceCaveat: parameters.failIfMajorPerformanceCaveat ?? false,
    xrCompatible: true,
  };
  try {
    return (canvas.getContext('webgl2', attributes) as WebGL2RenderingContext | null) ?? null;
  } catch {
    return null;
  }
}

/**
 * Tells whether a renderer canvas is a page canvas (not an offscreen one).
 *
 * @param canvas Canvas from the renderer settings.
 * @returns True for a page canvas.
 */
function webglXrReadyIsHtmlCanvas(canvas: unknown): canvas is HTMLCanvasElement {
  return typeof HTMLCanvasElement !== 'undefined' && canvas instanceof HTMLCanvasElement;
}

/**
 * Returns the page's localStorage, or null where it is blocked.
 *
 * @returns Storage.
 */
function webglXrReadyStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
