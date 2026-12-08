import { describe, expect, it } from 'vitest';
import {
  PATH_EDIT_SHORTCUTS,
  PATH_EDIT_SHORTCUT_REMINDERS,
  pathEditShortcutAction,
  pathEditShortcutText,
} from '@/path/edit/path_edit_shortcut.js';
import { generatorPathBarActionKeys } from '@/editor/tools/generator/generator_path_bar.js';

/**
 * Makes a key press.
 *
 * @param code KeyboardEvent.code.
 * @param modifiers Modifier keys held.
 * @returns Keyboard event.
 */
function press(code: string, modifiers: Partial<Record<'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey', boolean>> = {}) {
  return new KeyboardEvent('keydown', { code, ...modifiers });
}

describe('Path tools shortcuts', () => {
  it('runs a tool for its key with exactly its modifiers', () => {
    expect(pathEditShortcutAction('KeyE', press('KeyE'))).toBe('add');
    expect(pathEditShortcutAction('KeyE', press('KeyE', { shiftKey: true }))).toBeNull();
    expect(pathEditShortcutAction('KeyR', press('KeyR'))).toBeNull();
    expect(pathEditShortcutAction('KeyR', press('KeyR', { shiftKey: true }))).toBe('reverse');
    expect(pathEditShortcutAction('Digit3', press('Digit3', { shiftKey: true }))).toBe('kind:Bezier');
    expect(pathEditShortcutAction('Digit3', press('Digit3'))).toBeNull();
    expect(pathEditShortcutAction('Digit5', press('Digit5', { shiftKey: true }))).toBe('kind:Quadratic');
    expect(pathEditShortcutAction('Digit5', press('Digit5'))).toBeNull();
    expect(pathEditShortcutAction('BracketRight', press('BracketRight'))).toBe('twist:more');
    expect(pathEditShortcutAction('BracketLeft', press('BracketLeft', { shiftKey: true }))).toBe('twist:less-fine');
    expect(pathEditShortcutAction('KeyA', press('KeyA', { metaKey: true }))).toBe('select:all');
    expect(pathEditShortcutAction('KeyA', press('KeyA', { altKey: true }))).toBe('select:none');
    expect(pathEditShortcutAction('KeyT', press('KeyT', { altKey: true }))).toBe('twist:reset');
  });

  it('runs nothing for a mix of modifiers, an unknown key, or a plain key without an event', () => {
    expect(pathEditShortcutAction('KeyA', press('KeyA', { ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(pathEditShortcutAction('KeyQ', press('KeyQ'))).toBeNull();
    expect(pathEditShortcutAction('', undefined)).toBeNull();
    expect(pathEditShortcutAction('KeyK', undefined)).toBe('subdivide');
  });

  it('gives each key and modifier one tool, and each tool one shortcut', () => {
    const presses = PATH_EDIT_SHORTCUTS.map((each) => `${each.modifiers}+${each.keyCode}`);
    expect(new Set(presses).size).toBe(presses.length);
    const actions = PATH_EDIT_SHORTCUTS.map((each) => each.action);
    expect(new Set(actions).size).toBe(actions.length);
    expect(new Set(PATH_EDIT_SHORTCUTS.map((each) => each.id)).size).toBe(PATH_EDIT_SHORTCUTS.length);
  });

  it('has a shortcut for every path tool, shown as people type it', () => {
    for (const key of generatorPathBarActionKeys()) expect(pathEditShortcutText(key), key).toBeTruthy();
    expect(pathEditShortcutText('reverse')).toBe('Shift+R');
    expect(pathEditShortcutText('nothing')).toBeUndefined();
  });

  it('lists every shortcut in Settings > Keyboard', () => {
    const listed = PATH_EDIT_SHORTCUT_REMINDERS.map(([, , keys]) => keys).join(' ');
    for (const each of PATH_EDIT_SHORTCUTS) expect(listed, each.shortcut).toContain(each.shortcut.replace(/\d$/, ''));
    expect(
      PATH_EDIT_SHORTCUT_REMINDERS.every(([id, label]) => id.startsWith('path-') && label.endsWith('(Path Tools)')),
    ).toBe(true);
  });
});
