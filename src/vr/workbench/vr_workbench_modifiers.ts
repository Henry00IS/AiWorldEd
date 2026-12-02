import type * as THREE from 'three';
import { CommandModifierStackSet } from '@/modifier/stack/command_modifier_stack_set.js';
import { modifierStackKinds } from '@/modifier/stack/modifier_stack_catalog.js';
import {
  modifierStackAdd,
  modifierStackDuplicate,
  modifierStackMove,
  modifierStackParameterSet,
  modifierStackPatch,
  modifierStackRemove,
} from '@/modifier/stack/modifier_stack_operations.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierStackOwnerCandidate } from '@/modifier/stack/owner/modifier_stack_owner.js';
import { MODIFIER_STACK_ADD_MENU_SECTIONS } from '@/modifier/stack/ui/panel_properties_modifier_stack_section.js';
import type { ModifierStackEntry, ModifierStackSettings } from '@/modifier/stack/modifier_stack_types.js';
import type { VrWorkbenchInspectorHost } from './vr_workbench_inspector.js';
import { vrModifierCardTools } from './vr_workbench_modifier_card.js';
import {
  VR_WORKBENCH_MODIFIERS,
  vrModifierCanDuplicate,
  vrModifierPlace,
  vrModifierTool,
  type VrModifierEdit,
  type VrWorkbenchModifierHost,
} from './vr_workbench_modifier_types.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

export { VR_WORKBENCH_MODIFIERS, type VrModifierEdit, type VrWorkbenchModifierHost };

/**
 * Finds the object whose stack the inspector edits for a selection: the only
 * selected modifier volume, or the only selected brush or CSG group.
 *
 * @param objects Selected objects.
 * @returns Stack owner, or null.
 */
export function vrModifierTarget(objects: readonly THREE.Object3D[]): THREE.Object3D | null {
  const only = objects.length === 1 ? objects[0] : undefined;
  if (!only) return null;
  return ModifierVolume.isVolume(only) || modifierStackOwnerCandidate(only) ? only : null;
}

/**
 * Returns the stack after an edit.
 *
 * @param stack Current stack.
 * @param edit Edit.
 * @returns Next stack.
 */
function vrModifierNext(stack: ModifierStackSettings, edit: VrModifierEdit): ModifierStackSettings {
  if (edit.kind === 'add') return modifierStackAdd(stack, edit.id);
  if (edit.kind === 'remove')
    return vrModifierPlace(stack, edit.id).isPinned ? stack : modifierStackRemove(stack, edit.id);
  if (edit.kind === 'duplicate') return vrModifierDuplicated(stack, edit.id);
  if (edit.kind === 'enabled') return modifierStackPatch(stack, edit.id, { enabled: edit.value });
  if (edit.kind === 'param') return modifierStackParameterSet(stack, edit.id, edit.key, edit.value);
  if (edit.kind === 'move') return vrModifierMoved(stack, edit.id, edit.delta);
  const last = stack.modifiers.at(-1);
  return last && !vrModifierPlace(stack, last.id).isPinned ? modifierStackRemove(stack, last.id) : stack;
}

/**
 * Duplicates a modifier right after itself, as the desktop card menu does.
 *
 * @param stack Stack.
 * @param id Modifier id.
 * @returns Next stack (unchanged when pinned or full).
 */
function vrModifierDuplicated(stack: ModifierStackSettings, id: string): ModifierStackSettings {
  return vrModifierCanDuplicate(vrModifierPlace(stack, id)) ? modifierStackDuplicate(stack, id) : stack;
}

/**
 * Moves a modifier up (earlier) or down (later) in its stack.
 *
 * @param stack Stack.
 * @param id Modifier id.
 * @param delta -1 up, 1 down.
 * @returns Next stack (unchanged at either end, and a generator's pinned first
 *   modifier never moves nor has anything moved above it).
 */
function vrModifierMoved(stack: ModifierStackSettings, id: string, delta: number): ModifierStackSettings {
  const { index, top, isPinned } = vrModifierPlace(stack, id);
  if (index < 0 || isPinned) return stack;
  return modifierStackMove(stack, id, Math.max(top, index + delta));
}

/**
 * Builds the undoable stack edit, as the inspector's Add Modifier and remove
 * buttons push it.
 *
 * @param target Stack owner.
 * @param edit Edit.
 * @returns Command, or null when the stack would not change (full or empty).
 */
export function vrModifierCommandBuild(target: THREE.Object3D, edit: VrModifierEdit): CommandModifierStackSet | null {
  const before = ModifierVolume.read(target);
  const after = vrModifierNext(ModifierVolume.read(target), edit);
  if (JSON.stringify(after) === JSON.stringify(before)) return null;
  return new CommandModifierStackSet(target, before, after);
}

/**
 * Builds the Modifiers tab: the selected stack's modifiers (poke one to open
 * its card), every kind of the inspector's Add Modifier menu, then Remove Last
 * Modifier; or, with a card open, that card's tiles.
 *
 * @param host Editor.
 * @returns Tools, or none when the editor cannot edit stacks.
 */
export function vrWorkbenchCatalogModifiers(
  host: VrWorkbenchModifierHost & VrWorkbenchInspectorHost,
): VrWorkbenchTool[] {
  const edit = host.modifierEdit;
  if (!edit) return [];
  const stack = host.modifierStack?.() ?? null;
  const entries = stack?.modifiers ?? [];
  const card = host.modifierCard;
  const open = card ? entries.find((entry) => entry.id === card.id) : undefined;
  if (card && stack && open) return vrModifierCardTools(host, edit, card, stack, open);
  const sections = new Set<string>(MODIFIER_STACK_ADD_MENU_SECTIONS.map(([category]) => category));
  const kinds = modifierStackKinds.filter((kind) => sections.has(kind.category));
  return [
    ...(card ? entries.map((entry, index) => vrModifierCardOpenTool(card, entry, index)) : []),
    ...kinds.map((kind) => vrModifierTool(`Add ${kind.label}`, () => edit({ kind: 'add', id: kind.id }))),
    vrModifierTool('Remove Last Modifier', () => edit({ kind: 'removeLast' })),
  ];
}

/**
 * Builds the tile that opens one modifier's card.
 *
 * @param card Open-card holder.
 * @param entry Modifier.
 * @param index Its place in the stack.
 * @returns Tool.
 */
function vrModifierCardOpenTool(
  card: { id: string | null },
  entry: ModifierStackEntry,
  index: number,
): VrWorkbenchTool {
  const label = `${index + 1}. ${entry.name}${entry.enabled ? '' : ' (Off)'} ▸`;
  return {
    ...vrModifierTool(label, () => (card.id = entry.id)),
    kind: 'toggle',
    id: vrWorkbenchToolId(VR_WORKBENCH_MODIFIERS, `card:${entry.id}`),
  };
}

/**
 * Describes a stack edit for the status bar.
 *
 * @param edit Edit.
 * @param isDone False when the stack would not change.
 * @returns Message.
 */
export function vrModifierEditStatus(edit: VrModifierEdit, isDone: boolean): string {
  if (!isDone && edit.kind === 'add') return 'The modifier stack is full';
  if (!isDone)
    return edit.kind === 'param' || edit.kind === 'enabled' ? 'Nothing to change' : 'Not possible for this modifier';
  if (edit.kind === 'add') return 'Added a modifier';
  if (edit.kind === 'removeLast' || edit.kind === 'remove') return 'Removed the modifier';
  if (edit.kind === 'duplicate') return 'Duplicated the modifier';
  if (edit.kind === 'move') return edit.delta < 0 ? 'Moved the modifier up' : 'Moved the modifier down';
  if (edit.kind === 'enabled') return edit.value ? 'Turned the modifier on' : 'Turned the modifier off';
  const shown = typeof edit.value === 'boolean' ? (edit.value ? 'On' : 'Off') : String(edit.value);
  return `${edit.label ?? edit.key}: ${edit.shown ?? shown}`;
}
