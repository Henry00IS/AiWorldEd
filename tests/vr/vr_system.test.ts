import { describe, expect, it, vi } from 'vitest';
import type { PlayerSystem } from '@/player/player_system.js';
import type { Viewport3D } from '@/viewports/core/viewport_3d.js';
import { VrSystem } from '@/vr/vr_system.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';

/**
 * Builds a host whose window has the given XR system.
 *
 * @param xr XR system, or undefined.
 * @param options Player and viewport presence.
 * @returns Host and its status spy.
 */
function hostFake(
  xr: Partial<XRSystem> | undefined,
  options: { isPlaying?: boolean; hasViewport?: boolean } = {},
): { host: VrSystemHost; status: ReturnType<typeof vi.fn> } {
  const status = vi.fn();
  const player = { getIsPlaying: () => options.isPlaying ?? false } as unknown as PlayerSystem;
  const host = {
    targetWindow: { navigator: { xr }, isSecureContext: true } as unknown as Window,
    playerSystem: () => player,
    perspectiveViewport: () => (options.hasViewport === false ? null : ({} as Viewport3D)),
    showStatusMessage: status,
  } as unknown as VrSystemHost;
  return { host, status };
}

describe('VrSystem', () => {
  it('reports availability and tells listeners', async () => {
    const { host } = hostFake({ isSessionSupported: async () => true });
    const system = new VrSystem(host);
    const listener = vi.fn();
    system.subscribe(listener);
    expect(system.getSupport()).toBeNull();
    expect((await system.supportCheck()).state).toBe('supported');
    expect(listener).toHaveBeenCalled();
  });

  it('refuses to start during desktop play mode without asking for a session', async () => {
    const requestSession = vi.fn();
    const { host, status } = hostFake({ requestSession }, { isPlaying: true });
    const system = new VrSystem(host);
    await system.toggle();
    expect(requestSession).not.toHaveBeenCalled();
    expect(system.getState()).toBe('idle');
    expect(system.getLastError()).toMatch(/play mode/);
    expect(status).toHaveBeenCalled();
  });

  it('refuses without a perspective viewport or WebXR', async () => {
    const noViewport = new VrSystem(hostFake({ requestSession: vi.fn() }, { hasViewport: false }).host);
    await noViewport.start();
    expect(noViewport.getLastError()).toMatch(/perspective viewport/);
    const noXr = new VrSystem(hostFake(undefined).host);
    await noXr.start();
    expect(noXr.getLastError()).toMatch(/WebXR/);
  });

  it('asks for the session inside the click and recovers when the browser refuses', async () => {
    const requestSession = vi.fn(() => Promise.reject(new Error('NotAllowedError')));
    const system = new VrSystem(hostFake({ requestSession }).host);
    const started = system.toggle();
    expect(requestSession).toHaveBeenCalledWith('immersive-vr', expect.anything());
    expect(system.getState()).toBe('starting');
    await started;
    expect(system.getState()).toBe('idle');
    expect(system.getLastError()).toMatch(/NotAllowedError/);
  });
});

describe('VrSystem simulator', () => {
  it('refuses to simulate without a perspective viewport, and needs no WebXR', async () => {
    const system = new VrSystem(hostFake(undefined, { hasViewport: false }).host);
    await system.simulate();
    expect(system.getState()).toBe('idle');
    expect(system.getLastError()).toMatch(/perspective viewport/);
  });
});
