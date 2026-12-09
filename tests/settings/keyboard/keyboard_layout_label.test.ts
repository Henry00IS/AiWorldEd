import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  keyboardCodeLayoutLabel,
  keyboardLayoutLabelsReady,
  keyboardLayoutLabelsReset,
} from '@/settings/keyboard/keyboard_layout_label.js';

describe('keyboard_layout_label', () => {
  afterEach(() => keyboardLayoutLabelsReset());

  it('falls back to the QWERTY style label without a keyboard map', () => {
    expect(keyboardCodeLayoutLabel('KeyQ')).toBe('Q');
    expect(keyboardCodeLayoutLabel('Digit7')).toBe('7');
  });

  it('shows the key cap printed at the position on the user layout', async () => {
    const azerty = new Map([['KeyQ', 'a']]);
    await keyboardLayoutLabelsReady({ keyboard: { getLayoutMap: async () => azerty } });
    expect(keyboardCodeLayoutLabel('KeyQ')).toBe('A');
    expect(keyboardCodeLayoutLabel('KeyG')).toBe('G');
  });

  it('reads the map again when the layout changes', async () => {
    let map = new Map([['KeyQ', 'a']]);
    let changed: () => void = () => undefined;
    await keyboardLayoutLabelsReady({
      keyboard: {
        getLayoutMap: async () => map,
        addEventListener: (_type, listener) => {
          changed = listener;
        },
      },
    });
    map = new Map([['KeyQ', "'"]]);
    changed();
    await vi.waitFor(() => expect(keyboardCodeLayoutLabel('KeyQ')).toBe("'"));
  });

  it('keeps working when reading the map fails', async () => {
    await keyboardLayoutLabelsReady({
      keyboard: { getLayoutMap: () => Promise.reject(new Error('blocked')) },
    });
    expect(keyboardCodeLayoutLabel('KeyQ')).toBe('Q');
  });
});
