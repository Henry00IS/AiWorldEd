import * as THREE from 'three';
import { VR_LOCOMOTION_VOID_FLOOR_Y } from '@/vr/locomotion/vr_locomotion_constants.js';

/** Grid size (meters) and cells. */
const VR_FLOOR_GRID_SIZE = 80;
const VR_FLOOR_GRID_CELLS = 80;

/**
 * The editor's grid plane as a floor in VR: the desktop grid is a viewport
 * overlay the headset never sees, and an empty level needs something to stand
 * on visually (the body stands on this plane where the level has no ground).
 *
 * @returns Grid object (dispose with vrFloorGridDispose).
 */
export function vrFloorGridCreate(): THREE.GridHelper {
  const grid = new THREE.GridHelper(VR_FLOOR_GRID_SIZE, VR_FLOOR_GRID_CELLS, 0x6a6a6a, 0x3a3a3a);
  grid.name = 'VR Floor Grid';
  grid.position.y = VR_LOCOMOTION_VOID_FLOOR_Y + 0.001;
  const material = grid.material as THREE.LineBasicMaterial;
  material.transparent = true;
  material.opacity = 0.55;
  material.depthWrite = false;
  grid.raycast = () => undefined;
  return grid;
}

/**
 * Frees a floor grid.
 *
 * @param grid Grid.
 */
export function vrFloorGridDispose(grid: THREE.GridHelper): void {
  grid.removeFromParent();
  grid.geometry.dispose();
  (grid.material as THREE.Material).dispose();
}
