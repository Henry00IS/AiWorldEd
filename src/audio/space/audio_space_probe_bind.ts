import * as THREE from 'three';
import type { ManagerSelection } from '@/selection/object/manager_selection.js';
import { computeWorldBoundsFromObjects } from '@/audio/spatial/audio_bounds_closest_sound_pose.js';
import { audioSpaceProbe } from '@/audio/space/audio_space_probe.js';
import { SolidModelRegistry } from '@/solid/model/solid_model_registry.js';
import { SolidBrushVisual } from '@/solid/model/solid_brush_visual.js';

/** Provides live selection world bounds for volumetric snap placement. */
export type AudioSelectionBoundsProvider = () => THREE.Box3 | null;

let selectionBoundsProvider: AudioSelectionBoundsProvider | null = null;

/** Reused mesh list refilled on every probe sample. */
const probeSolidMeshes: THREE.Mesh[] = [];

/**
 * Binds the shared audio space probe to the live editor world and selection.
 *
 * @param worldObject Root world group containing solid geometry.
 * @param selectionManager Selection manager for the probe origin.
 * @param isEditingBusy Tells whether an edit drag is active, so acoustic work
 *   waits.
 */
export function bindEditorAudioSpaceProbe(
  worldObject: THREE.Object3D,
  selectionManager: ManagerSelection,
  isEditingBusy: () => boolean = () => false,
): void {
  selectionBoundsProvider = () => computeWorldBoundsFromObjects(Array.from(selectionManager.getSelectedObjects()));
  audioSpaceProbe.bind({
    getProbeOrigin: () => computeSelectionProbeOrigin(selectionManager),
    getSolidMeshes: () => collectSolidMeshes(worldObject),
    getSolidModels: () => Array.from(SolidModelRegistry.collectUnder(worldObject)),
    isEditingBusy,
  });
}

/**
 * Returns the current selection world AABB for volumetric sound placement.
 *
 * @returns Selection bounds, or null when unbound/empty.
 */
export function getAudioSelectionWorldBounds(): THREE.Box3 | null {
  if (!selectionBoundsProvider) {
    return null;
  }
  return selectionBoundsProvider();
}

/**
 * Computes a world-space probe origin from the current selection centers.
 *
 * @param selectionManager Selection manager.
 * @returns Average world position of selected objects, or origin when empty.
 */
function computeSelectionProbeOrigin(selectionManager: ManagerSelection): THREE.Vector3 {
  const selected = selectionManager.getSelectedObjects();
  if (selected.size === 0) {
    return new THREE.Vector3(0, 0, 0);
  }
  const sum = new THREE.Vector3();
  const worldPosition = new THREE.Vector3();
  selected.forEach((object) => {
    object.getWorldPosition(worldPosition);
    sum.add(worldPosition);
  });
  return sum.multiplyScalar(1 / selected.size);
}

/**
 * Collects visible solid meshes under the world root into a reused list.
 *
 * @param worldObject World root.
 * @returns Mesh list for room ray probes, valid until the next call.
 */
function collectSolidMeshes(worldObject: THREE.Object3D): readonly THREE.Mesh[] {
  probeSolidMeshes.length = 0;
  worldObject.traverse(pushProbeSolidMesh);
  return probeSolidMeshes;
}

/**
 * Adds one traversed object to the probe mesh list when it is a visible mesh
 * that renders a surface. Brush hulls are skipped: the compiled result carries
 * the real walls, and a subtractive hull would close the opening it cuts.
 *
 * @param child Traversed object.
 */
function pushProbeSolidMesh(child: THREE.Object3D): void {
  if (child instanceof THREE.Mesh && child.visible && child.geometry && isAcousticSurfaceMesh(child)) {
    probeSolidMeshes.push(child);
  }
}

/**
 * Tells whether a mesh is a rendered surface rather than a brush hull or an
 * invisible helper.
 *
 * @param mesh Candidate mesh.
 * @returns True when rays should hit it.
 */
function isAcousticSurfaceMesh(mesh: THREE.Mesh): boolean {
  if (SolidBrushVisual.isBrushObject(mesh)) {
    return false;
  }
  const material = mesh.material;
  if (Array.isArray(material)) {
    return material.some((entry) => entry.visible);
  }
  return material.visible;
}
