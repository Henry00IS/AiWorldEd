import * as THREE from 'three';
import { CommandObjectColorSet } from '@/outliner/commands/command_object_color_set.js';
import { filterUnlockedObjects } from '@/utils/object_lock.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** Bench tab of material colors for the selection. */
export const VR_WORKBENCH_COLORS = 'Colors';

/** The bench's color palette: name and color. */
export const VR_WORKBENCH_COLOR_PALETTE: ReadonlyArray<readonly [string, number]> = [
  ['White', 0xffffff],
  ['Light Grey', 0xbfbfbf],
  ['Grey', 0x808080],
  ['Charcoal', 0x333333],
  ['Red', 0xd64541],
  ['Orange', 0xf08c2e],
  ['Yellow', 0xf2d14b],
  ['Green', 0x4caf50],
  ['Teal', 0x2bb3a3],
  ['Blue', 0x3d7bd9],
  ['Purple', 0x8e5ac8],
  ['Pink', 0xe86fa8],
  ['Brown', 0x8b5a3c],
  ['Sand', 0xd8c39a],
];

/** What the Colors tab needs from the editor. */
export interface VrWorkbenchColorHost {
  /** Colors the selection's materials (one undo step). */
  colorApply?: (colorHex: number) => void;
  /** Color of the first selected mesh, or null. */
  colorCurrent?: () => number | null;
}

/**
 * Lists the meshes under the selection whose single material has a color
 * (groups color all their meshes; locked objects are left alone).
 *
 * @param objects Selected objects.
 * @returns Meshes, each once.
 */
export function vrColorMeshes(objects: readonly THREE.Object3D[]): THREE.Mesh[] {
  const meshes = new Set<THREE.Mesh>();
  for (const object of filterUnlockedObjects(objects)) {
    object.traverse((each) => {
      if (each instanceof THREE.Mesh && vrColorMaterial(each) !== null) meshes.add(each);
    });
  }
  return filterUnlockedObjects([...meshes]);
}

/**
 * Returns a mesh's colored material.
 *
 * @param mesh Mesh.
 * @returns Material with a color, or null.
 */
function vrColorMaterial(mesh: THREE.Mesh): THREE.MeshStandardMaterial | null {
  const material = mesh.material;
  if (!material || Array.isArray(material) || !('color' in material)) return null;
  return material as THREE.MeshStandardMaterial;
}

/**
 * Builds the undo step that colors the selection, as the inspector's color
 * picker does.
 *
 * @param objects Selected objects.
 * @param colorHex New color.
 * @returns Command, or null when nothing would change.
 */
export function vrColorCommandBuild(
  objects: readonly THREE.Object3D[],
  colorHex: number,
): CommandObjectColorSet | null {
  const meshes = vrColorMeshes(objects);
  const originals = meshes.map((mesh) => vrColorMaterial(mesh)?.color.getHex() ?? colorHex);
  if (originals.every((original) => original === colorHex)) return null;
  return new CommandObjectColorSet(meshes, colorHex, originals);
}

/**
 * Reads the first selected mesh's color.
 *
 * @param objects Selected objects.
 * @returns Color, or null.
 */
export function vrColorOf(objects: readonly THREE.Object3D[]): number | null {
  const mesh = vrColorMeshes(objects)[0];
  return mesh ? (vrColorMaterial(mesh)?.color.getHex() ?? null) : null;
}

/**
 * Builds the Colors tab.
 *
 * @param host Editor.
 * @returns Tools (none without color support).
 */
export function vrWorkbenchCatalogColors(host: VrWorkbenchColorHost): VrWorkbenchTool[] {
  const apply = host.colorApply;
  if (!apply) return [];
  return VR_WORKBENCH_COLOR_PALETTE.map(([label, colorHex]) => ({
    id: vrWorkbenchToolId(VR_WORKBENCH_COLORS, label),
    category: VR_WORKBENCH_COLORS,
    label,
    kind: 'action',
    run: () => apply(colorHex),
    isEnabled: () => true,
    isOn: () => host.colorCurrent?.() === colorHex,
    swatch: `#${colorHex.toString(16).padStart(6, '0')}`,
  }));
}
