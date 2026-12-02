import { describe, expect, it, vi } from 'vitest';
import {
  WEBGL_XR_READY_KEY,
  webglXrReadyApply,
  webglXrReadyIsOn,
  webglXrReadySet,
} from '@/viewports/webgl/webgl_xr_ready.js';

/**
 * Builds an in-memory storage.
 *
 * @returns Storage.
 */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  } as unknown as Storage;
}

describe('webglXrReady', () => {
  it('is off until chosen, and remembers the choice', () => {
    const storage = memoryStorage();
    expect(webglXrReadyIsOn(storage)).toBe(false);
    webglXrReadySet(true, storage);
    expect(storage.getItem(WEBGL_XR_READY_KEY)).toBe('on');
    expect(webglXrReadyIsOn(storage)).toBe(true);
    webglXrReadySet(false, storage);
    expect(webglXrReadyIsOn(storage)).toBe(false);
  });

  it('creates an XR-compatible WebGL 2 context with the renderer settings when on', () => {
    const canvas = document.createElement('canvas');
    const context = {};
    const getContext = vi.spyOn(canvas, 'getContext').mockReturnValue(context as RenderingContext);
    const navigatorXr = Object.getOwnPropertyDescriptor(navigator, 'xr');
    Object.defineProperty(navigator, 'xr', { value: {}, configurable: true });
    try {
      const parameters = webglXrReadyApply({ canvas, antialias: true }, true);
      expect(parameters.context).toBe(context);
      expect(getContext).toHaveBeenCalledWith(
        'webgl2',
        expect.objectContaining({ xrCompatible: true, antialias: true }),
      );
    } finally {
      if (navigatorXr) Object.defineProperty(navigator, 'xr', navigatorXr);
      else delete (navigator as Navigator & { xr?: unknown }).xr;
    }
  });

  it('leaves the settings alone when off or without WebXR', () => {
    const canvas = document.createElement('canvas');
    const parameters = { canvas };
    expect(webglXrReadyApply(parameters, false)).toBe(parameters);
    if (!('xr' in navigator)) expect(webglXrReadyApply(parameters, true)).toBe(parameters);
  });
});
