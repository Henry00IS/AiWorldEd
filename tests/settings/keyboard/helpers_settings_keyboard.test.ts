import { describe, expect, it } from 'vitest';
import { createDefaultKeyboardShortcutSettings } from '@/settings/store/settings_defaults.js';
import {
  areShortcutsEqual,
  isPhysicalKeyboardShortcutAction,
  isValidKeyboardShortcut,
  mergeKeyboardShortcutSettings,
  sanitizeKeyboardShortcut,
} from '@/settings/keyboard/helpers_settings_keyboard.js';

describe('settings_keyboard_helpers', () => {
  it('validates complete shortcut objects', () => {
    const valid = { code: 'KeyA', ctrl: true, shift: false, alt: false, meta: false };
    expect(isValidKeyboardShortcut(valid)).toBe(true);
    expect(isValidKeyboardShortcut({ code: 'KeyA' })).toBe(false);
  });

  it('sanitizes partial or string shortcut storage forms', () => {
    const fallback = { code: 'KeyW', ctrl: false, shift: false, alt: false, meta: false };
    expect(sanitizeKeyboardShortcut('KeyQ', fallback)).toEqual({ ...fallback, code: 'KeyQ' });
    expect(sanitizeKeyboardShortcut(null, fallback)).toEqual(fallback);
  });

  it('binds the play gear key to the physical key left of W by default', () => {
    expect(createDefaultKeyboardShortcutSettings().play_gear).toEqual({
      code: 'KeyQ',
      ctrl: false,
      shift: false,
      alt: false,
      meta: false,
    });
    expect(isPhysicalKeyboardShortcutAction('play_gear')).toBe(true);
    expect(isPhysicalKeyboardShortcutAction('move')).toBe(false);
  });

  it('gives the play gear key its default when older stored settings do not have it', () => {
    const defaults = createDefaultKeyboardShortcutSettings();
    const { play_gear: _removed, ...older } = defaults;
    expect(mergeKeyboardShortcutSettings(defaults, older).play_gear.code).toBe('KeyQ');
  });

  it('merges every action from a partial keyboard settings map', () => {
    const defaults = createDefaultKeyboardShortcutSettings();
    const customMove = { code: 'KeyZ', ctrl: false, shift: false, alt: false, meta: false };
    const merged = mergeKeyboardShortcutSettings(defaults, { move: customMove });
    expect(merged.move).toEqual(customMove);
    expect(merged.rotate).toEqual(defaults.rotate);
    expect(areShortcutsEqual(merged.rotate, defaults.rotate)).toBe(true);
  });
});
