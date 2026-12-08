import * as THREE from 'three';
import type { ManagerSelection } from '@/selection/object/manager_selection.js';
import { computeWorldBoundsFromObjects } from '@/audio/spatial/audio_bounds_closest_sound_pose.js';
import { audioSpaceProbe } from '@/audio/space/audio_space_probe.js';

/** Provides live selection world bounds for volumetric snap placement. */
export type AudioSelectionBoundsProvider = () => THREE.Box3 | null;

let selectionBoundsProvider: AudioSelectionBoundsProvider | null = null;

/** Reused mesh list refilled on every probe sample. */
const probeSolidMeshes: THREE.Mesh[] = [];

/** Reused ignored-object list refilled on every probe sample. */
const probeIgnoredObjects: THREE.Object3D[] = [];

/**
 * Binds the shared audio space probe to the live editor world and selection.
 *
 * @param worldObject Root world group containing solid geometry.
 * @param selectionManager Selection manager for probe origin and ignores.
 */
export function bindEditorAudioSpaceProbe(worldObject: THREE.Object3D, selectionManager: ManagerSelection): void {
  selectionBoundsProvider = () => computeWorldBoundsFromObjects(Array.from(selectionManager.getSelectedObjects()));
  audioSpaceProbe.bind({
    getProbeOrigin: () => computeSelectionProbeOrigin(selectionManager),
    getSolidMeshes: () => collectSolidMeshes(worldObject),
    getIgnoredObjects: () => collectIgnoredObjects(selectionManager),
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
 * Collects visible solid meshes under the world root into a reused list. Sphere
 * culling during the six probe rays keeps 2000+ brush scenes cheap; no
 * hierarchy-order cap.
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
 * Adds one traversed object to the probe mesh list when it is a visible mesh.
 *
 * @param child Traversed object.
 */
function pushProbeSolidMesh(child: THREE.Object3D): void {
  if (child instanceof THREE.Mesh && child.visible && child.geometry) {
    probeSolidMeshes.push(child);
  }
}

/**
 * Copies the current selection into a reused list for probe ignores.
 *
 * @param selectionManager Selection manager.
 * @returns Selected objects, valid until the next call.
 */
function collectIgnoredObjects(selectionManager: ManagerSelection): readonly THREE.Object3D[] {
  probeIgnoredObjects.length = 0;
  selectionManager.getSelectedObjects().forEach(pushProbeIgnoredObject);
  return probeIgnoredObjects;
}

/**
 * Adds one selected object to the probe ignore list.
 *
 * @param object Selected object.
 */
function pushProbeIgnoredObject(object: THREE.Object3D): void {
  probeIgnoredObjects.push(object);
}
