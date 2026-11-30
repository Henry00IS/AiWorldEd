import type { EditMeshToolCommand } from './edit_mesh_tool_command.js';

/** Modifier combination required to start an Edit Mode modelling shortcut. */
export type EditMeshShortcutModifiers = 'none' | 'ctrl' | 'shift';

/**
 * Single source of truth for Edit Mode modelling shortcuts and keyboard tab
 * rows.
 */
export interface EditMeshShortcutReminder {
  /** Stable control row suffix for Settings > Keyboard. */
  readonly id: string;
  /** Human-readable action label shown in Settings > Keyboard. */
  readonly label: string;
  /** Shortcut display text shown in Settings > Keyboard. */
  readonly shortcut: string;
  /** KeyboardEvent.code matched when handling keydown. */
  readonly keyCode: string;
  /** Required modifier keys for keydown matching. */
  readonly modifiers: EditMeshShortcutModifiers;
  /** Edit Mode command started by the shortcut. */
  readonly command: EditMeshToolCommand;
}

/**
 * Edit Mode modelling shortcuts registered with both key handling and keyboard
 * settings.
 */
export const EDIT_MESH_SHORTCUT_REMINDERS: readonly EditMeshShortcutReminder[] = [
  {
    id: 'edit-extrude',
    label: 'Extrude Faces (Edit Mode)',
    shortcut: 'E',
    keyCode: 'KeyE',
    modifiers: 'none',
    command: 'extrude_faces',
  },
  {
    id: 'edit-inset',
    label: 'Inset Faces (Edit Mode)',
    shortcut: 'I',
    keyCode: 'KeyI',
    modifiers: 'none',
    command: 'inset_faces',
  },
  {
    id: 'edit-connect',
    label: 'Connect Vertices (Edit Mode)',
    shortcut: 'J',
    keyCode: 'KeyJ',
    modifiers: 'none',
    command: 'connect_vertices',
  },
  {
    id: 'edit-split',
    label: 'Split Faces (Edit Mode)',
    shortcut: 'Y',
    keyCode: 'KeyY',
    modifiers: 'none',
    command: 'split_faces',
  },
  {
    id: 'edit-bevel',
    label: 'Bevel Edges (Edit Mode)',
    shortcut: 'Ctrl+B',
    keyCode: 'KeyB',
    modifiers: 'ctrl',
    command: 'bevel_edges',
  },
  {
    id: 'edit-duplicate-faces',
    label: 'Duplicate Faces (Edit Mode)',
    shortcut: 'Shift+D',
    keyCode: 'KeyD',
    modifiers: 'shift',
    command: 'duplicate_faces',
  },
];

/**
 * Resolves the supported modifier state from a keyboard event.
 *
 * @param event Browser keyboard event.
 * @returns Supported modifier state, or null when unsupported modifiers are
 *   held.
 */
function editMeshShortcutModifiersFromEvent(event: KeyboardEvent): EditMeshShortcutModifiers | null {
  if (event.altKey || event.metaKey) return null;
  if (event.ctrlKey) return event.shiftKey ? null : 'ctrl';
  return event.shiftKey ? 'shift' : 'none';
}

/**
 * Returns the modelling command a plain key, Shift+D or Ctrl+B starts in Edit
 * Mode.
 *
 * @param keyCode Key code.
 * @param event Keyboard event, when one is known.
 * @param modifierPressed Whether the editor reports a held modifier; only used
 *   when no event is known, since the editor counts Shift as one.
 * @returns Command, or null when the key or its modifiers start none.
 */
export function editMeshPlainKeyCommand(
  keyCode: string,
  event: KeyboardEvent | undefined,
  modifierPressed: boolean,
): EditMeshToolCommand | null {
  if (!event) {
    if (modifierPressed) return null;
    const match = EDIT_MESH_SHORTCUT_REMINDERS.find((row) => row.keyCode === keyCode && row.modifiers === 'none');
    return match ? match.command : null;
  }
  const modifiers = editMeshShortcutModifiersFromEvent(event);
  if (modifiers === null) return null;
  const match = EDIT_MESH_SHORTCUT_REMINDERS.find((row) => row.keyCode === keyCode && row.modifiers === modifiers);
  return match ? match.command : null;
}
