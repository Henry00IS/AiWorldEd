import { describe, expect, it, vi } from 'vitest';
import { VR_COMFORT_VIGNETTE_KEY, VrComfortSettings } from '@/vr/comfort/vr_comfort_settings.js';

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

describe('VrComfortSettings', () => {
  it('keeps the vignette off by default, remembers turning it on and tells listeners', () => {
    const storage = memoryStorage();
    const settings = new VrComfortSettings(storage);
    expect(settings.isVignetteOn()).toBe(false);
    const listener = vi.fn();
    const stop = settings.subscribe(listener);
    settings.vignetteSet(true);
    expect(listener).toHaveBeenCalledOnce();
    expect(storage.getItem(VR_COMFORT_VIGNETTE_KEY)).toBe('on');
    expect(new VrComfortSettings(storage).isVignetteOn()).toBe(true);
    stop();
    settings.vignetteSet(false);
    expect(listener).toHaveBeenCalledOnce();
  });

  it('lasts the session when the storage refuses', () => {
    const refusing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;
    const settings = new VrComfortSettings(refusing);
    settings.vignetteSet(true);
    expect(settings.isVignetteOn()).toBe(true);
  });
});
