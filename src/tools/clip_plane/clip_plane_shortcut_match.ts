import { keyboardEventMatchesCode } from '@/input/keyboard_event_match.js';
import { createDefaultKeyboardShortcutSettings } from '@/settings/store/settings_defaults.js';
import type { KeyboardShortcut, KeyboardShortcutSettings } from '@/settings/store/settings_types.js';

/** Clip plane actions that can be rebound in Settings, Keyboard. */
export type ClipPlaneShortcutAction = 'clip_flip' | 'clip_commit' | 'clip_split';

const CLIP_PLANE_SHORTCUT_ACTIONS: readonly ClipPlaneShortcutAction[] = ['clip_flip', 'clip_commit', 'clip_split'];

/**
 * Supplies the live keyboard shortcut settings, so clip keys follow rebinds.
 *
 * @returns Current keyboard shortcut settings.
 */
export type KeyboardShortcutSettingsProvider = () => KeyboardShortcutSettings;

/**
 * Resolves which clip plane action a key press triggers, using the configured
 * shortcuts (defaults: F flip, Enter clip, X split).
 *
 * @param keyCode Layout-stable key code string for the press.
 * @param event Browser keyboard event when available.
 * @param getShortcuts Live shortcut settings provider, or null for defaults.
 * @returns Matching clip action, or null.
 */
export function resolveClipPlaneShortcutAction(
  keyCode: string,
  event: KeyboardEvent | undefined,
  getShortcuts: KeyboardShortcutSettingsProvider | null,
): ClipPlaneShortcutAction | null {
  const shortcuts = getShortcuts ? getShortcuts() : createDefaultKeyboardShortcutSettings();
  for (const action of CLIP_PLANE_SHORTCUT_ACTIONS) {
    if (clipPlaneKeyMatchesShortcut(keyCode, event, shortcuts[action])) {
      return action;
    }
  }
  return null;
}

/**
 * Keeps the numpad Enter key working wherever the main Enter key is bound.
 *
 * @param pressedCode Code of the pressed key.
 * @param shortcutCode Configured shortcut code.
 * @returns True when numpad Enter stands in for Enter.
 */
function isNumpadEnterForEnter(pressedCode: string, shortcutCode: string): boolean {
  return pressedCode === 'NumpadEnter' && shortcutCode === 'Enter';
}

/**
 * Matches a key press against one configured shortcut, including modifiers.
 *
 * @param keyCode Layout-stable key code string for the press.
 * @param event Browser keyboard event when available.
 * @param shortcut Configured shortcut.
 * @returns True when the press matches.
 */
function clipPlaneKeyMatchesShortcut(
  keyCode: string,
  event: KeyboardEvent | undefined,
  shortcut: KeyboardShortcut,
): boolean {
  const codeMatches = event
    ? keyboardEventMatchesCode(event, shortcut.code) || isNumpadEnterForEnter(event.code, shortcut.code)
    : keyCode === shortcut.code || isNumpadEnterForEnter(keyCode, shortcut.code);
  if (!codeMatches) {
    return false;
  }
  if (!event) {
    return !shortcut.ctrl && !shortcut.shift && !shortcut.alt && !shortcut.meta;
  }
  return (
    event.ctrlKey === shortcut.ctrl &&
    event.shiftKey === shortcut.shift &&
    event.altKey === shortcut.alt &&
    event.metaKey === shortcut.meta
  );
}
