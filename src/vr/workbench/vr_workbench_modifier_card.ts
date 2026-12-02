import { modifierStackKindFind } from '@/modifier/stack/modifier_stack_catalog.js';
import type { ModifierStackEntry, ModifierStackField } from '@/modifier/stack/modifier_stack_types.js';
import type { VrNumpadField } from '@/vr/numpad/vr_numpad_field.js';
import { vrNumpadFieldTool, type VrWorkbenchInspectorHost } from './vr_workbench_inspector.js';
import {
  VR_WORKBENCH_MODIFIERS,
  vrModifierTool,
  type VrModifierEdit,
  type VrWorkbenchModifierHost,
} from './vr_workbench_modifier_types.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** Field types the bench edits (the rest stay on the desktop card). */
const VR_MODIFIER_CARD_TYPES = new Set<ModifierStackField['type']>(['number', 'choice', 'boolean']);

/** Card host: the stack, its edits and the pad. */
type VrModifierCardHost = VrWorkbenchModifierHost & VrWorkbenchInspectorHost;

/**
 * Reads a modifier's settings with defaults filled in.
 *
 * @param entry Modifier.
 * @returns Parameters.
 */
export function vrModifierParameters(entry: ModifierStackEntry): Record<string, unknown> {
  return modifierStackKindFind(entry.kind)?.normalizeParameters(entry.parameters) ?? entry.parameters;
}

/**
 * Lists the fields a card shows on the bench for the current settings, as the
 * desktop card shows them (visible, not hidden, of an editable type).
 *
 * @param entry Modifier.
 * @returns Fields.
 */
export function vrModifierCardFields(entry: ModifierStackEntry): ModifierStackField[] {
  const kind = modifierStackKindFind(entry.kind);
  if (!kind) return [];
  const parameters = vrModifierParameters(entry);
  return kind.fields.filter(
    (field) => VR_MODIFIER_CARD_TYPES.has(field.type) && !field.hidden && field.visible?.(parameters) !== false,
  );
}

/**
 * Returns the choice after the current one, wrapping around.
 *
 * @param field Choice field.
 * @param value Current value.
 * @returns Next stored value.
 */
export function vrModifierChoiceNext(field: ModifierStackField, value: unknown): string {
  const choices = field.choices ?? [];
  const index = choices.findIndex((choice) => choice.value === value);
  return choices[(index + 1) % Math.max(1, choices.length)]?.value ?? String(field.default);
}

/**
 * Reads a modifier's current settings from the live stack.
 *
 * @param host Host.
 * @param id Modifier id.
 * @returns Parameters, or null once it is gone.
 */
function vrModifierLive(host: VrModifierCardHost, id: string): Record<string, unknown> | null {
  const entry = host.modifierStack?.()?.find((candidate) => candidate.id === id);
  return entry ? vrModifierParameters(entry) : null;
}

/**
 * Builds the pad field of a number setting (each Enter or nudge is one undo
 * step).
 *
 * @param host Host.
 * @param edit Stack edit.
 * @param entry Modifier.
 * @param field Number field.
 * @returns Pad field.
 */
export function vrModifierNumpadField(
  host: VrModifierCardHost,
  edit: (edit: VrModifierEdit) => void,
  entry: ModifierStackEntry,
  field: ModifierStackField,
): VrNumpadField {
  const read = (): number | null => {
    const value = vrModifierLive(host, entry.id)?.[field.key];
    return typeof value === 'number' ? value : null;
  };
  return {
    key: `modifier.${entry.id}.${field.key}`,
    title: field.label,
    read,
    commit: (value) => edit({ kind: 'param', id: entry.id, key: field.key, value, label: field.label }),
    step: () => (field.integer ? 1 : (field.step ?? host.snapSteps?.().move ?? 0.25)),
    ...(field.integer ? { integer: true } : {}),
    ...(field.min !== undefined ? { min: field.min } : {}),
    ...(field.max !== undefined ? { max: field.max } : {}),
  };
}

/**
 * Builds the tile of one setting: a number opens the pad, a choice steps to the
 * next option, a switch flips.
 *
 * @param host Host.
 * @param edit Stack edit.
 * @param entry Modifier.
 * @param field Field.
 * @returns Tool.
 */
function vrModifierFieldTool(
  host: VrModifierCardHost,
  edit: (edit: VrModifierEdit) => void,
  entry: ModifierStackEntry,
  field: ModifierStackField,
): VrWorkbenchTool {
  if (field.type === 'number')
    return vrNumpadFieldTool(host, VR_WORKBENCH_MODIFIERS, vrModifierNumpadField(host, edit, entry, field));
  const value = vrModifierParameters(entry)[field.key];
  const live = (): unknown => vrModifierLive(host, entry.id)?.[field.key] ?? value;
  const next = (): boolean | string =>
    field.type === 'boolean' ? live() !== true : vrModifierChoiceNext(field, live());
  const run = (): void => edit({ kind: 'param', id: entry.id, key: field.key, value: next(), label: field.label });
  const id = vrWorkbenchToolId(VR_WORKBENCH_MODIFIERS, `field:${entry.id}:${field.key}`);
  if (field.type === 'boolean')
    return { ...vrModifierTool(field.label, run), id, kind: 'toggle', isOn: () => live() === true };
  const shown = field.choices?.find((choice) => choice.value === value)?.label ?? String(value);
  return { ...vrModifierTool(`${field.label}: ${shown}`, run), id, kind: 'toggle' };
}

/**
 * Builds an open card's tiles: back to the stack, move up or down, on or off,
 * remove, then its settings.
 *
 * @param host Host.
 * @param edit Stack edit.
 * @param card Open-card holder.
 * @param entry Open modifier.
 * @returns Tools.
 */
export function vrModifierCardTools(
  host: VrModifierCardHost,
  edit: (edit: VrModifierEdit) => void,
  card: { id: string | null },
  entry: ModifierStackEntry,
): VrWorkbenchTool[] {
  const tile = (label: string, run: () => void): VrWorkbenchTool => ({ ...vrModifierTool(label, run), kind: 'toggle' });
  const isOn = (): boolean =>
    host.modifierStack?.()?.find((candidate) => candidate.id === entry.id)?.enabled ?? entry.enabled;
  return [
    tile(`◂ ${entry.name}`, () => (card.id = null)),
    tile('Move Up', () => edit({ kind: 'move', id: entry.id, delta: -1 })),
    tile('Move Down', () => edit({ kind: 'move', id: entry.id, delta: 1 })),
    { ...tile('On', () => edit({ kind: 'enabled', id: entry.id, value: !isOn() })), isOn },
    tile('Remove', () => {
      card.id = null;
      edit({ kind: 'remove', id: entry.id });
    }),
    ...vrModifierCardFields(entry).map((field) => vrModifierFieldTool(host, edit, entry, field)),
  ];
}
