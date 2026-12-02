import type * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { VrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import {
  VR_SAFE_FRAMEBUFFER_SCALE,
  VR_SAFE_SESSION_INIT,
  VrSafeStart,
  vrSafeReferenceSpace,
} from '@/vr/session/vr_safe_start.js';
import type { VrXrFrameLoopTimers } from '@/vr/session/vr_xr_frame_loop.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';

/**
 * Builds a session that ends when asked.
 *
 * @returns Session.
 */
function sessionFake(): XRSession {
  const target = new EventTarget() as EventTarget & {
    enabledFeatures?: string[];
    visibilityState?: string;
    requestAnimationFrame?: unknown;
    end?: unknown;
  };
  target.enabledFeatures = ['viewer', 'local', 'local-floor'];
  target.visibilityState = 'visible';
  target.requestAnimationFrame = vi.fn(() => 1);
  target.end = vi.fn(async () => void target.dispatchEvent(new Event('end')));
  return target as unknown as XRSession;
}

/**
 * Builds a host around a renderer whose XR manager records its calls.
 *
 * @param session Session the browser grants.
 * @returns Host, XR manager, desktop loop counts, timers and the trail.
 */
function setup(session: XRSession) {
  const xr = {
    setReferenceSpaceType: vi.fn(),
    setFramebufferScaleFactor: vi.fn(),
    setAnimationLoop: vi.fn(),
    setSession: vi.fn(async () => undefined),
    getBaseLayer: () => null,
    getReferenceSpace: () => ({}),
    enabled: false,
  };
  const renderer = { xr } as unknown as THREE.WebGLRenderer;
  const driven = { begin: 0, end: 0 };
  const requestSession = vi.fn(async () => session);
  const host = {
    targetWindow: { navigator: { xr: { requestSession } } },
    renderer: () => renderer,
    scene: () => ({}),
    clearColor: () => 0,
    showStatusMessage: vi.fn(),
    frameLoop: { externalDriverBegin: () => driven.begin++, externalDriverEnd: () => driven.end++ },
  } as unknown as VrSystemHost;
  const runs: (() => void)[] = [];
  const timers: VrXrFrameLoopTimers = { set: (run) => runs.push(run), clear: () => (runs.length = 0) };
  const crumbs = new VrBreadcrumbs(
    null,
    () => 0,
    () => undefined,
  );
  return { safe: new VrSafeStart(host, crumbs, timers), xr, driven, runs, crumbs, requestSession };
}

describe('VrSafeStart', () => {
  it('opens a minimal session and lets three.js join it at a smaller scale', async () => {
    const session = sessionFake();
    const { safe, xr, driven, requestSession } = setup(session);
    await safe.start('three');
    expect(requestSession).toHaveBeenCalledWith('immersive-vr', VR_SAFE_SESSION_INIT);
    expect(xr.setFramebufferScaleFactor).toHaveBeenCalledWith(VR_SAFE_FRAMEBUFFER_SCALE);
    expect(xr.setReferenceSpaceType).toHaveBeenCalledWith('local-floor');
    expect(xr.setSession).toHaveBeenCalledWith(session);
    expect(safe.getMode()).toBe('three');
    expect(driven).toEqual({ begin: 1, end: 0 });
    safe.stop();
    await Promise.resolve();
    expect(safe.getMode()).toBeNull();
    expect(driven).toEqual({ begin: 1, end: 1 });
    expect(xr.setAnimationLoop).toHaveBeenLastCalledWith(null);
  });

  it('ends the session when no frame was drawn in time', async () => {
    const session = sessionFake();
    const { safe, runs, crumbs } = setup(session);
    await safe.start('three');
    runs.shift()?.();
    await Promise.resolve();
    expect(crumbs.read().join('\n')).toMatch(/stalled: no safe headset frame within 8 s/);
    expect(safe.getMode()).toBeNull();
  });

  it('falls back to the local space without local-floor', () => {
    expect(vrSafeReferenceSpace({ enabledFeatures: ['local'] } as unknown as XRSession)).toBe('local');
  });
});
