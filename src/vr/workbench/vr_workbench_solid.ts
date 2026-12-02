import type * as THREE from 'three';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import type { SolidBrushOrderEnd } from '@/solid/commands/brushes/command_solid_brushes_reorder.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** What the solid model tiles need from the editor. */
export interface VrWorkbenchSolidHost {
  /** Moves the selected brushes first or last in the CSG order. */
  brushOrderSet?: (end: SolidBrushOrderEnd) => void;
  /** Replaces the selected shape generators with the brushes they build. */
  generatorBake?: () => void;
  /**
   * Whether the active solid model starts solid, so subtractive brushes carve
   * rooms.
   */
  invertedWorldIsOn?: () => boolean;
  /** Turns inverted world on or off for the active solid model. */
  invertedWorldSet?: (inverted: boolean) => void;
}

/**
 * Lists the selected shape generators that can turn into brushes (as the
 * inspector's Convert to Brush offers).
 *
 * @param objects Selected objects.
 * @returns Generator volumes.
 */
export function vrBakeableGenerators(objects: readonly THREE.Object3D[]): THREE.Object3D[] {
  return objects.filter((object) => ModifierVolume.isGenerator(object));
}

/**
 * Builds a solid model tile.
 *
 * @param category Tab.
 * @param label Label.
 * @param run Action.
 * @returns Tool.
 */
function vrWorkbenchSolidTool(category: string, label: string, run: () => void): VrWorkbenchTool {
  return { id: vrWorkbenchToolId(category, label), category, label, kind: 'action', run, isEnabled: () => true };
}

/**
 * Builds the CSG order and Convert to Brushes tiles.
 *
 * @param host Editor.
 * @param category Tab they go on.
 * @returns Tools.
 */
export function vrWorkbenchCatalogSolid(host: VrWorkbenchSolidHost, category: string): VrWorkbenchTool[] {
  const order = host.brushOrderSet;
  const bake = host.generatorBake;
  return [
    ...(order
      ? [
          vrWorkbenchSolidTool(category, 'Brush: To First In CSG Order', () => order('first')),
          vrWorkbenchSolidTool(category, 'Brush: To Last In CSG Order', () => order('last')),
        ]
      : []),
    ...(bake ? [vrWorkbenchSolidTool(category, 'Convert Shape To Brushes', bake)] : []),
  ];
}

/**
 * Builds the Inverted World toggle (the inspector's checkbox): the active solid
 * model starts solid and subtractive brushes carve rooms out of it.
 *
 * @param host Editor.
 * @param category Tab it goes on.
 * @returns The tile, or none when the editor offers no inverted world.
 */
export function vrWorkbenchCatalogInvertedWorld(host: VrWorkbenchSolidHost, category: string): VrWorkbenchTool[] {
  const isOn = host.invertedWorldIsOn;
  const set = host.invertedWorldSet;
  if (!isOn || !set) return [];
  const tool = vrWorkbenchSolidTool(category, 'Inverted World (Carve Rooms)', () => set(!isOn()));
  tool.isOn = isOn;
  return [tool];
}
