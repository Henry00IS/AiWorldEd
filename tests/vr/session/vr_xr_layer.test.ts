import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vrXrHasLayersFeature, vrXrLayerReport, vrXrWithoutProjectionLayers } from '@/vr/session/vr_xr_layer.js';

describe('vr_xr_layer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hides the Layers API from three.js while joining, and restores it even on failure', async () => {
    class BindingFake {
      createProjectionLayer(): void {}
    }
    vi.stubGlobal('XRWebGLBinding', BindingFake);
    const seen = await vrXrWithoutProjectionLayers(async () => 'createProjectionLayer' in BindingFake.prototype);
    expect(seen).toBe(false);
    expect('createProjectionLayer' in BindingFake.prototype).toBe(true);
    await expect(
      vrXrWithoutProjectionLayers(async () => {
        throw new Error('join failed');
      }),
    ).rejects.toThrow('join failed');
    expect('createProjectionLayer' in BindingFake.prototype).toBe(true);
  });

  it('runs the work as is where the browser has no Layers API', async () => {
    await expect(vrXrWithoutProjectionLayers(async () => 7)).resolves.toBe(7);
  });

  it('reads the layers feature and describes a plain WebGL layer', () => {
    expect(vrXrHasLayersFeature({ enabledFeatures: ['local', 'layers'] } as unknown as XRSession)).toBe(true);
    expect(vrXrHasLayersFeature({} as XRSession)).toBe(false);
    class LayerFake {
      framebufferWidth = 4936;
      framebufferHeight = 2740;
      antialias = true;
      static getNativeFramebufferScaleFactor(): number {
        return 1.234;
      }
    }
    vi.stubGlobal('XRWebGLLayer', LayerFake);
    const renderer = { xr: { getBaseLayer: () => new LayerFake() } } as unknown as THREE.WebGLRenderer;
    expect(vrXrLayerReport(renderer, {} as XRSession, 1)).toBe(
      'XRWebGLLayer 4936x2740, antialias on, scale asked 1, native 1.23',
    );
  });
});
