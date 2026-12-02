import type * as THREE from 'three';
import { CommandModifierStackSet } from '@/modifier/stack/command_modifier_stack_set.js';
import { modifierStackKinds } from '@/modifier/stack/modifier_stack_catalog.js';
import { modifierStackAdd, modifierStackRemove } from '@/modifier/stack/modifier_stack_operations.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierStackOwnerCandidate } from '@/modifier/stack/owner/modifier_stack_owner.js';
import { MODIFIER_STACK_ADD_MENU_SECTIONS } from '@/modifier/stack/ui/panel_properties_modifier_stack_section.js';
import type { ModifierStackSettings } from '@/modifier/stack/modifier_stack_types.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** Bench tab of the inspector's Add Modifier menu. */
export const VR_WORKBENCH_MODIFIERS = 'Modifiers';

/** A stack edit the bench asks for. */
export type VrModifierEdit = { kind: 'add'; id: string } | { kind: 'removeLast' };

/** What the modifier tiles need from the editor. */
export interface VrWorkbenchModifierHost {
  /** Edits the stack of the selected brush, group or modifier volume. */
  modifierEdit?: (edit: VrModifierEdit) => void;
}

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
  const last = stack.modifiers.at(-1);
  return last ? modifierStackRemove(stack, last.id) : stack;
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
 * Builds a modifier tile.
 *
 * @param label Label.
 * @param run Action.
 * @returns Tool.
 */
function vrModifierTool(label: string, run: () => void): VrWorkbenchTool {
  const category = VR_WORKBENCH_MODIFIERS;
  return { id: vrWorkbenchToolId(category, label), category, label, kind: 'action', run, isEnabled: () => true };
}

/**
 * Builds the Modifiers tab: every kind of the inspector's Add Modifier menu,
 * then Remove Last Modifier.
 *
 * @param host Editor.
 * @returns Tools, or none when the editor cannot edit stacks.
 */
export function vrWorkbenchCatalogModifiers(host: VrWorkbenchModifierHost): VrWorkbenchTool[] {
  const edit = host.modifierEdit;
  if (!edit) return [];
  const sections = new Set<string>(MODIFIER_STACK_ADD_MENU_SECTIONS.map(([category]) => category));
  const kinds = modifierStackKinds.filter((kind) => sections.has(kind.category));
  return [
    ...kinds.map((kind) => vrModifierTool(`Add ${kind.label}`, () => edit({ kind: 'add', id: kind.id }))),
    vrModifierTool('Remove Last Modifier', () => edit({ kind: 'removeLast' })),
  ];
}
