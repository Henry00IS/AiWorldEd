import { MODIFIER_STACK_MAX_MODIFIERS } from '@/modifier/stack/modifier_stack_settings.js';
import type { ModifierStackSettings, ModifierStackValue } from '@/modifier/stack/modifier_stack_types.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** Bench tab of the inspector's Add Modifier menu. */
export const VR_WORKBENCH_MODIFIERS = 'Modifiers';

/** A stack edit the bench asks for. */
export type VrModifierEdit =
  | { kind: 'add'; id: string }
  | { kind: 'removeLast' }
  | { kind: 'remove'; id: string }
  | { kind: 'duplicate'; id: string }
  | { kind: 'move'; id: string; delta: number }
  | { kind: 'enabled'; id: string; value: boolean }
  | { kind: 'param'; id: string; key: string; value: ModifierStackValue; label?: string; shown?: string };

/** A library texture as a texture setting needs it. */
export interface VrModifierTexture {
  /** Library id. */
  id: string;
  /** Name. */
  name: string;
  /** Thumbnail source. */
  previewUrl?: string;
}

/** What the modifier tiles need from the editor. */
export interface VrWorkbenchModifierHost {
  /** Edits the stack of the selected brush, group or modifier volume. */
  modifierEdit?: (edit: VrModifierEdit) => void;
  /** Reads the stack of the selected stack owner, or null without one. */
  modifierStack?: () => ModifierStackSettings | null;
  /** Lists the project's textures, for texture settings. */
  textures?: () => readonly VrModifierTexture[];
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

/**
 * Where a modifier sits in its stack, and what the desktop card menu allows for
 * it.
 */
export interface VrModifierPlace {
  /** Index in the stack, or -1. */
  index: number;
  /**
   * First index that can move: 1 in a generator stack, whose first modifier
   * builds the shape.
   */
  top: number;
  /** Modifier count. */
  count: number;
  /**
   * Whether it is a generator stack's pinned first modifier (no move, duplicate
   * or delete).
   */
  isPinned: boolean;
}

/**
 * Finds a modifier's place, as the desktop modifier card menu does.
 *
 * @param stack Stack.
 * @param id Modifier id.
 * @returns Place.
 */
export function vrModifierPlace(stack: ModifierStackSettings, id: string): VrModifierPlace {
  const index = stack.modifiers.findIndex((entry) => entry.id === id);
  const top = stack.role === 'generator' ? 1 : 0;
  return { index, top, count: stack.modifiers.length, isPinned: index < top };
}

/**
 * Whether a modifier can be duplicated (not pinned, stack not full).
 *
 * @param place Place.
 * @returns True when allowed.
 */
export function vrModifierCanDuplicate(place: VrModifierPlace): boolean {
  return !place.isPinned && place.count < MODIFIER_STACK_MAX_MODIFIERS;
}
