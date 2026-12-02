import type { VrTextField } from '@/vr/textpad/vr_textpad_field.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** What the name tiles need from the editor and the keyboard. */
export interface VrWorkbenchNameHost {
  /**
   * Reads the name of the only selected object, or null unless exactly one is
   * selected.
   */
  objectNameRead?: () => string | null;
  /** Renames the only selected object (one undo step, as the outliner does). */
  objectRename?: (name: string) => void;
  /**
   * Opens the text keyboard on a field (closes it when it is already open
   * there).
   */
  textpadOpen?: (field: VrTextField) => void;
  /** Returns the key of the field the keyboard is open on, or null. */
  textpadFieldKey?: () => string | null;
}

/**
 * Builds the text field of the selected object's name.
 *
 * @param host Editor.
 * @returns Field, or null without editor support.
 */
export function vrObjectNameField(host: VrWorkbenchNameHost): VrTextField | null {
  const read = host.objectNameRead;
  const rename = host.objectRename;
  if (!read || !rename) return null;
  return { key: 'object.name', title: 'Name', read, commit: rename };
}

/**
 * Builds a tile that opens the keyboard on a text field: it shows the text and
 * is lit while the keyboard types into it.
 *
 * @param host Keyboard.
 * @param category Tab.
 * @param field Field.
 * @param label Caption, or the field's title and text by default.
 * @returns Tool.
 */
export function vrTextFieldTool(
  host: VrWorkbenchNameHost,
  category: string,
  field: VrTextField,
  label?: string,
): VrWorkbenchTool {
  const text = field.read();
  return {
    id: vrWorkbenchToolId(category, label ?? field.key),
    category,
    label: label ?? `${field.title}: ${text ?? '—'}`,
    kind: 'toggle',
    run: () => host.textpadOpen?.(field),
    isEnabled: () => field.read() !== null,
    isOn: () => host.textpadFieldKey?.() === field.key,
  };
}

/**
 * Builds the name tile of a tab (none without editor or keyboard support).
 *
 * @param host Editor and keyboard.
 * @param category Tab.
 * @param label Caption, or "Name: <name>" by default.
 * @returns Zero or one tool.
 */
export function vrWorkbenchNameTools(host: VrWorkbenchNameHost, category: string, label?: string): VrWorkbenchTool[] {
  const field = vrObjectNameField(host);
  return field && host.textpadOpen ? [vrTextFieldTool(host, category, field, label)] : [];
}
