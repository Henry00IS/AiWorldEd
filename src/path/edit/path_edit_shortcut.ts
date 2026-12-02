/** Modifier keys a path tools shortcut needs. */
export type PathEditShortcutModifiers = 'none' | 'shift' | 'ctrl' | 'alt';

/** One keyboard shortcut of the path tools. */
export interface PathEditShortcut {
  /** Stable row id for Settings > Keyboard. */
  readonly id: string;
  /** What the shortcut does, as Settings > Keyboard lists it. */
  readonly label: string;
  /** Keys as shown to people, such as Shift+R. */
  readonly shortcut: string;
  /** KeyboardEvent.code it matches. */
  readonly keyCode: string;
  /** Modifier keys it needs. */
  readonly modifiers: PathEditShortcutModifiers;
  /** Path tool it runs, by the key of its button. */
  readonly action: string;
}

/**
 * Shortcuts of the path tools, used while a path is selected. They follow the
 * Edit Mode keys where an Edit Mode tool does the same kind of thing: E adds, K
 * cuts in a point, Ctrl+A and Alt+A select all or none.
 */
export const PATH_EDIT_SHORTCUTS: readonly PathEditShortcut[] = [
  pathEditShortcut('add', 'Add Point', 'E', 'KeyE', 'none'),
  pathEditShortcut('subdivide', 'Subdivide', 'K', 'KeyK', 'none'),
  pathEditShortcut('delete', 'Delete Points', 'Del', 'Delete', 'none'),
  pathEditShortcut('kind:Straight', 'Straight Stretches', 'Shift+1', 'Digit1', 'shift'),
  pathEditShortcut('kind:Smooth', 'Smooth Stretches', 'Shift+2', 'Digit2', 'shift'),
  pathEditShortcut('kind:Bezier', 'Bezier Stretches', 'Shift+3', 'Digit3', 'shift'),
  pathEditShortcut('kind:Arc', 'Arc Stretches', 'Shift+4', 'Digit4', 'shift'),
  pathEditShortcut('kind:Quadratic', 'Quadratic Stretches', 'Shift+5', 'Digit5', 'shift'),
  pathEditShortcut('closed', 'Open / Close Path', 'C', 'KeyC', 'none'),
  pathEditShortcut('reverse', 'Reverse Path', 'Shift+R', 'KeyR', 'shift'),
  pathEditShortcut('twist:less', 'Twist −45°', '[', 'BracketLeft', 'none'),
  pathEditShortcut('twist:more', 'Twist +45°', ']', 'BracketRight', 'none'),
  pathEditShortcut('twist:less-fine', 'Twist −15°', 'Shift+[', 'BracketLeft', 'shift'),
  pathEditShortcut('twist:more-fine', 'Twist +15°', 'Shift+]', 'BracketRight', 'shift'),
  pathEditShortcut('twist:reset', 'Remove Twist', 'Alt+T', 'KeyT', 'alt'),
  pathEditShortcut('select:all', 'Select All Points', 'Ctrl+A', 'KeyA', 'ctrl'),
  pathEditShortcut('select:none', 'Select No Points', 'Alt+A', 'KeyA', 'alt'),
];

/**
 * Makes one shortcut row.
 *
 * @param action Key of the button it runs.
 * @param name What it does.
 * @param shortcut Keys as shown.
 * @param keyCode KeyboardEvent.code.
 * @param modifiers Modifier keys.
 * @returns Shortcut.
 */
function pathEditShortcut(
  action: string,
  name: string,
  shortcut: string,
  keyCode: string,
  modifiers: PathEditShortcutModifiers,
): PathEditShortcut {
  const id = `path-${action.replace(/[^a-z]+/gi, '-').toLowerCase()}`;
  return { id, label: `${name} (Path Tools)`, shortcut, keyCode, modifiers, action };
}

/**
 * Returns the modifier keys a keyboard event holds, or null for a mix the path
 * tools never use.
 *
 * @param event Keyboard event, or undefined when none is known.
 * @returns Modifier keys, or null.
 */
function pathEditShortcutModifiersOf(event: KeyboardEvent | undefined): PathEditShortcutModifiers | null {
  if (!event) return 'none';
  const held = [event.shiftKey, event.ctrlKey || event.metaKey, event.altKey].filter(Boolean).length;
  if (held > 1) return null;
  if (event.shiftKey) return 'shift';
  if (event.ctrlKey || event.metaKey) return 'ctrl';
  return event.altKey ? 'alt' : 'none';
}

/**
 * Returns the path tool a key press runs.
 *
 * @param keyCode KeyboardEvent.code.
 * @param event Keyboard event, or undefined when none is known.
 * @returns Key of the button, or null when the press runs none.
 */
export function pathEditShortcutAction(keyCode: string, event: KeyboardEvent | undefined): string | null {
  const modifiers = pathEditShortcutModifiersOf(event);
  const match = PATH_EDIT_SHORTCUTS.find((each) => each.keyCode === keyCode && each.modifiers === modifiers);
  return match?.action ?? null;
}

/**
 * Returns the keys of a path tool, as shown to people.
 *
 * @param action Key of the button.
 * @returns Keys such as Shift+R, or undefined for a tool without one.
 */
export function pathEditShortcutText(action: string): string | undefined {
  return PATH_EDIT_SHORTCUTS.find((each) => each.action === action)?.shortcut;
}

/** Path tools rows of Settings > Keyboard, with pairs of keys on one row. */
export const PATH_EDIT_SHORTCUT_REMINDERS: ReadonlyArray<readonly [string, string, string]> = [
  ['path-add', 'Add Point (Path Tools)', 'E'],
  ['path-subdivide', 'Subdivide (Path Tools)', 'K'],
  ['path-delete', 'Delete Points (Path Tools)', 'Del'],
  ['path-kinds', 'Straight / Smooth / Bezier / Arc / Quadratic (Path Tools)', 'Shift+1 … Shift+5'],
  ['path-closed', 'Open / Close Path (Path Tools)', 'C'],
  ['path-reverse', 'Reverse Path (Path Tools)', 'Shift+R'],
  ['path-twist', 'Twist −45° / +45° (Path Tools)', '[ / ]'],
  ['path-twist-fine', 'Twist −15° / +15° (Path Tools)', 'Shift+[ / Shift+]'],
  ['path-twist-reset', 'Remove Twist (Path Tools)', 'Alt+T'],
  ['path-select-all', 'Select All / No Points (Path Tools)', 'Ctrl+A / Alt+A'],
];
