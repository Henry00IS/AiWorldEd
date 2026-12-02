import type { ModifierStackEntry, ModifierStackValue } from '@/modifier/stack/modifier_stack_types.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** Bench tab of the inspector's Add Modifier menu. */
export const VR_WORKBENCH_MODIFIERS = 'Modifiers';

/** A stack edit the bench asks for. */
export type VrModifierEdit =
  | { kind: 'add'; id: string }
  | { kind: 'removeLast' }
  | { kind: 'remove'; id: string }
  | { kind: 'move'; id: string; delta: number }
  | { kind: 'enabled'; id: string; value: boolean }
  | { kind: 'param'; id: string; key: string; value: ModifierStackValue; label?: string };

/** What the modifier tiles need from the editor. */
export interface VrWorkbenchModifierHost {
  /** Edits the stack of the selected brush, group or modifier volume. */
  modifierEdit?: (edit: VrModifierEdit) => void;
  /** Lists the modifiers of the selected stack owner, or null without one. */
  modifierStack?: () => readonly ModifierStackEntry[] | null;
  /** Which modifier card the Modifiers tab has open (kept by the VR session). */
  modifierCard?: { id: string | null };
}

/**
 * Builds a modifier tile.
 *
 * @param label Label.
 * @param run Action.
 * @returns Tool.
 */
export function vrModifierTool(label: string, run: () => void): VrWorkbenchTool {
  const category = VR_WORKBENCH_MODIFIERS;
  return { id: vrWorkbenchToolId(category, label), category, label, kind: 'action', run, isEnabled: () => true };
}
