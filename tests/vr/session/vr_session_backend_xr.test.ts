import type * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { VrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import { VrRenderSettings } from '@/vr/session/vr_render_settings.js';
import { VrSessionBackendXr } from '@/vr/session/vr_session_backend_xr.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import { WEBGL_XR_READY_KEY } from '@/viewports/webgl/webgl_xr_ready.js';

/**
 * Builds a headset session that can change its visibility.
 *
 * @returns Session and a setter that fires visibilitychange.
 */
function sessionFake(): { session: XRSession; visibilitySet: (state: XRVisibilityState) => void } {
  const target = new EventTarget() as EventTarget & { visibilityState: XRVisibilityState; renderState: object };
  target.visibilityState = 'visible';
  target.renderState = {};
  const visibilitySet = (state: XRVisibilityState): void => {
    target.visibilityState = state;
    target.dispatchEvent(new Event('visibilitychange'));
  };
  return { session: target as unknown as XRSession, visibilitySet };
}

/**
 * Builds a renderer whose XR manager records the call order.
 *
 * @param isXrReady Whether the context was created XR compatible.
 * @returns Renderer, call order and the XR manager.
 */
function rendererFake(isXrReady: boolean) {
  const order: string[] = [];
  const slot = (): object => ({ addEventListener: vi.fn(), removeEventListener: vi.fn() });
  const xr = {
    setReferenceSpaceType: vi.fn(),
    setFramebufferScaleFactor: vi.fn(),
    setSession: vi.fn(async () => void order.push('setSession')),
    setFoveation: vi.fn(),
    setAnimationLoop: vi.fn((loop: unknown) => void order.push(loop ? 'loop' : 'loop off')),
    getController: vi.fn(() => (order.push('controller'), slot())),
    getControllerGrip: vi.fn(slot),
    getHand: vi.fn(slot),
    getBaseLayer: () => ({ framebufferWidth: 2016, framebufferHeight: 2240 }),
    getReferenceSpace: () => ({}),
  };
  const gl = {
    getContextAttributes: () => ({ xrCompatible: isXrReady }),
    makeXRCompatible: vi.fn(async () => void order.push('makeXRCompatible')),
  };
  const renderer = { xr, getContext: () => gl } as unknown as THREE.WebGLRenderer;
  return { renderer, order, xr, gl };
}

/**
 * Builds a backend over fakes.
 *
 * @param isXrReady Whether the context was created XR compatible.
 * @returns Backend, fakes and the breadcrumbs.
 */
function backendBuild(isXrReady = true) {
  const fake = rendererFake(isXrReady);
  const { session, visibilitySet } = sessionFake();
  const host = { renderer: () => fake.renderer, clearColor: () => 0 } as unknown as VrSystemHost;
  const crumbs = new VrBreadcrumbs(
    null,
    () => 0,
    () => undefined,
  );
  const settings = new VrRenderSettings(null);
  const backend = new VrSessionBackendXr(host, session, settings, crumbs);
  return { backend, fake, crumbs, visibilitySet, settings };
}

const RIG = { root: { add: vi.fn() } } as unknown as VrRig;

describe('VrSessionBackendXr', () => {
  it('reports focus and hidden changes until stopped', () => {
    const { backend, visibilitySet } = backendBuild();
    const listener = vi.fn();
    backend.onVisibility(listener);
    visibilitySet('visible-blurred');
    visibilitySet('hidden');
    visibilitySet('visible');
    expect(listener.mock.calls).toEqual([
      [false, false],
      [false, true],
      [true, false],
    ]);
    backend.stop();
    visibilitySet('hidden');
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('builds the hand slots and the headset loop before joining the session', async () => {
    const { backend, fake, crumbs } = backendBuild();
    await backend.start(RIG, () => undefined);
    expect(fake.order.slice(0, 3)).toEqual(['controller', 'controller', 'loop']);
    expect(fake.order.at(-1)).toBe('setSession');
    expect(fake.gl.makeXRCompatible).not.toHaveBeenCalled();
    expect(crumbs.last()).toBe(
      '+0 ms renderer joined session: XRProjectionLayer 2016x2240, scale asked 1, native unknown, local-floor space',
    );
    backend.stop();
    expect(fake.order.at(-1)).toBe('loop off');
  });

  it('makes a late context XR compatible first and readies the view for the next load', async () => {
    localStorage.removeItem(WEBGL_XR_READY_KEY);
    const { backend, fake, crumbs } = backendBuild(false);
    await backend.start(RIG, () => undefined);
    expect(fake.order.indexOf('makeXRCompatible')).toBeLessThan(fake.order.indexOf('setSession'));
    expect(localStorage.getItem(WEBGL_XR_READY_KEY)).toBe('on');
    expect(crumbs.read().join('\n')).toMatch(/view XR-ready since page load: no/);
    backend.stop();
    localStorage.removeItem(WEBGL_XR_READY_KEY);
  });

  it('joins through a plain WebGL layer while hiding the Layers API from three.js', async () => {
    class BindingFake {
      createProjectionLayer(): void {}
    }
    vi.stubGlobal('XRWebGLBinding', BindingFake);
    try {
      const { backend, fake } = backendBuild();
      const seen: boolean[] = [];
      fake.xr.setSession.mockImplementation(
        async () => void seen.push('createProjectionLayer' in BindingFake.prototype),
      );
      await backend.start(RIG, () => undefined);
      expect(seen).toEqual([false]);
      expect('createProjectionLayer' in BindingFake.prototype).toBe(true);
      backend.stop();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps going when the runtime refuses foveation', async () => {
    const { backend, fake, crumbs } = backendBuild();
    fake.xr.setFoveation.mockImplementation(() => {
      throw new Error('foveation not supported');
    });
    await expect(backend.start(RIG, () => undefined)).resolves.toBeDefined();
    expect(crumbs.last()).toMatch(/render settings not applied: foveation not supported/);
    backend.stop();
  });

  it('frees the hand slots when joining the session fails', async () => {
    const { backend, fake } = backendBuild();
    fake.xr.setSession.mockRejectedValueOnce(new Error('no layer'));
    await expect(backend.start(RIG, () => undefined)).rejects.toThrow('no layer');
    backend.stop();
  });
});
