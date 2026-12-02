import { modifierStackKindFind } from '@/modifier/stack/modifier_stack_catalog.js';
import type {
  ModifierStackEntry,
  ModifierStackField,
  ModifierStackSettings,
} from '@/modifier/stack/modifier_stack_types.js';
import type { VrNumpadField } from '@/vr/numpad/vr_numpad_field.js';
import { vrNumpadFieldTool, type VrWorkbenchInspectorHost } from './vr_workbench_inspector.js';
import {
  VR_WORKBENCH_MODIFIERS,
  vrModifierCanDuplicate,
  vrModifierPlace,
  vrModifierTool,
  type VrModifierEdit,
  type VrWorkbenchModifierHost,
} from './vr_workbench_modifier_types.js';
import { vrModifierTextureTool } from './vr_workbench_modifier_texture.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** Field types the bench edits (the rest stay on the desktop card). */
const VR_MODIFIER_CARD_TYPES = new Set<ModifierStackField['type']>(['number', 'choice', 'boolean', 'texture']);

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
  const entry = host.modifierStack?.()?.modifiers.find((candidate) => candidate.id === id);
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
    const live = vrModifierLive(host, entry.id);
    const value = live ? (live[field.key] ?? field.default) : null;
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
 * next option, a switch flips, a texture steps through the library.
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
  if (field.type === 'texture') return vrModifierTextureTool(host, edit, entry, field);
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
 * Builds a card tile (a toggle, so the toolgun keeps its tool).
 *
 * @param label Label.
 * @param run Action.
 * @param isEnabled Whether the desktop card menu allows it.
 * @returns Tool.
 */
function vrModifierCardTile(label: string, run: () => void, isEnabled = true): VrWorkbenchTool {
  return { ...vrModifierTool(label, run), kind: 'toggle', isEnabled: () => isEnabled };
}

/**
 * Builds an open card's tiles: back to the stack, move up or down, on or off,
 * duplicate, remove, then its settings. Like the desktop card menu, a
 * generator's first modifier cannot move, be duplicated or removed, and nothing
 * moves above it.
 *
 * @param host Host.
 * @param edit Stack edit.
 * @param card Open-card holder.
 * @param stack Stack holding the open modifier.
 * @param entry Open modifier.
 * @returns Tools.
 */
export function vrModifierCardTools(
  host: VrModifierCardHost,
  edit: (edit: VrModifierEdit) => void,
  card: { id: string | null },
  stack: ModifierStackSettings,
  entry: ModifierStackEntry,
): VrWorkbenchTool[] {
  const place = vrModifierPlace(stack, entry.id);
  const id = entry.id;
  const isOn = (): boolean =>
    host.modifierStack?.()?.modifiers.find((candidate) => candidate.id === id)?.enabled ?? entry.enabled;
  return [
    vrModifierCardTile(`◂ ${entry.name}`, () => (card.id = null)),
    vrModifierCardTile(
      'Move Up',
      () => edit({ kind: 'move', id, delta: -1 }),
      !place.isPinned && place.index > place.top,
    ),
    vrModifierCardTile(
      'Move Down',
      () => edit({ kind: 'move', id, delta: 1 }),
      !place.isPinned && place.index < place.count - 1,
    ),
    { ...vrModifierCardTile('On', () => edit({ kind: 'enabled', id, value: !isOn() })), isOn },
    vrModifierCardTile('Duplicate', () => edit({ kind: 'duplicate', id }), vrModifierCanDuplicate(place)),
    vrModifierCardTile('Remove', () => vrModifierCardRemove(card, edit, id), !place.isPinned),
    ...vrModifierCardFields(entry).map((field) => vrModifierFieldTool(host, edit, entry, field)),
  ];
}

/**
 * Closes the card, then removes its modifier.
 *
 * @param card Open-card holder.
 * @param edit Stack edit.
 * @param id Modifier id.
 */
function vrModifierCardRemove(card: { id: string | null }, edit: (edit: VrModifierEdit) => void, id: string): void {
  card.id = null;
  edit({ kind: 'remove', id });
}
