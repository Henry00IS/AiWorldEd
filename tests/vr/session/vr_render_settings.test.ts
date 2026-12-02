import { describe, expect, it, vi } from 'vitest';
import {
  VR_RENDER_QUEST,
  VR_RENDER_REFRESH_STEPS,
  VR_RENDER_SETTINGS_KEY,
  VrRenderSettings,
  vrRenderChoiceParse,
  vrRenderRefreshApply,
  vrRenderRefreshPick,
  vrRenderStepNext,
} from '@/vr/session/vr_render_settings.js';
import { VrSessionBackendXr } from '@/vr/session/vr_session_backend_xr.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';

/**
 * Builds an in-memory storage.
 *
 * @returns Storage.
 */
function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  } as unknown as Storage;
}

/**
 * Builds a headset session offering some refresh rates.
 *
 * @param rates Offered rates.
 * @param frameRate Current rate.
 * @returns Session and its rate request spy.
 */
function sessionWith(rates: number[], frameRate = 72): { session: XRSession; update: ReturnType<typeof vi.fn> } {
  const update = vi.fn(() => Promise.resolve());
  const session = {
    supportedFrameRates: new Float32Array(rates),
    frameRate,
    updateTargetFrameRate: update,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as XRSession;
  return { session, update };
}

describe('VR headset render settings', () => {
  it('starts at the Quest preset and remembers changes', () => {
    const storage = memoryStorage();
    const settings = new VrRenderSettings(storage);
    expect(settings.get()).toEqual(VR_RENDER_QUEST);
    const listener = vi.fn();
    settings.subscribe(listener);
    settings.set({ foveation: 0.33, refreshRate: null });
    expect(listener).toHaveBeenCalledOnce();
    expect(storage.getItem(VR_RENDER_SETTINGS_KEY)).toContain('0.33');
    expect(new VrRenderSettings(storage).get()).toEqual({ foveation: 0.33, framebufferScale: 1, refreshRate: null });
  });

  it('falls back to the preset for damaged or out-of-range values', () => {
    expect(vrRenderChoiceParse('not json')).toEqual(VR_RENDER_QUEST);
    expect(vrRenderChoiceParse('{"foveation":3,"framebufferScale":0.9,"refreshRate":"x"}')).toEqual({
      foveation: 1,
      framebufferScale: 0.9,
      refreshRate: 72,
    });
  });

  it('cycles steps and picks the nearest offered refresh rate', () => {
    expect(vrRenderStepNext(VR_RENDER_REFRESH_STEPS, null)).toBe(72);
    expect(vrRenderStepNext(VR_RENDER_REFRESH_STEPS, 120)).toBeNull();
    expect(vrRenderStepNext([1, 2], 7)).toBe(1);
    expect(vrRenderRefreshPick([72, 80, 90, 120], 90)).toBe(90);
    expect(vrRenderRefreshPick([60, 72], 90)).toBe(72);
    expect(vrRenderRefreshPick(undefined, 90)).toBeNull();
    expect(vrRenderRefreshPick([72, 90], null)).toBeNull();
  });

  it('asks the session for a new rate only when it differs and can change', () => {
    const { session, update } = sessionWith([72, 90], 72);
    vrRenderRefreshApply(session, 72);
    expect(update).not.toHaveBeenCalled();
    vrRenderRefreshApply(session, 90);
    expect(update).toHaveBeenCalledWith(90);
    expect(() => vrRenderRefreshApply({ supportedFrameRates: new Float32Array([90]) } as XRSession, 90)).not.toThrow();
  });

  it('sets resolution before the session, then foveation and refresh, live while it runs', async () => {
    const xr = {
      setReferenceSpaceType: vi.fn(),
      setFramebufferScaleFactor: vi.fn(),
      setSession: vi.fn(() => Promise.resolve()),
      setFoveation: vi.fn(),
      getController: vi.fn(() => ({ addEventListener: vi.fn(), removeEventListener: vi.fn() })),
      getControllerGrip: vi.fn(() => ({})),
      getHand: vi.fn(() => ({})),
      setAnimationLoop: vi.fn(),
      getBaseLayer: () => null,
      getReferenceSpace: () => null,
    };
    const renderer = { xr, getContext: () => ({ getContextAttributes: () => ({ xrCompatible: true }) }) };
    const host = { renderer: () => renderer } as unknown as VrSystemHost;
    const { session, update } = sessionWith([72, 90], 72);
    const settings = new VrRenderSettings(memoryStorage());
    settings.set({ framebufferScale: 0.9, foveation: 0.66, refreshRate: 72 });
    const backend = new VrSessionBackendXr(host, session, settings);
    const rig = { root: { add: vi.fn() } } as unknown as VrRig;
    await backend.start(rig, () => undefined).catch(() => undefined);
    expect(xr.setFramebufferScaleFactor).toHaveBeenCalledWith(0.9);
    expect(xr.setFoveation).toHaveBeenCalledWith(0.66);
    settings.set({ refreshRate: 90 });
    expect(update).toHaveBeenCalledWith(90);
    backend.stop();
    settings.set({ foveation: 0 });
    expect(xr.setFoveation).not.toHaveBeenCalledWith(0);
  });
});
