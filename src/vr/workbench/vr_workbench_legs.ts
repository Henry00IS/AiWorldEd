import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  VR_WORKBENCH_DEPTH,
  VR_WORKBENCH_TOP_HEIGHT,
  VR_WORKBENCH_TOP_THICKNESS,
  VR_WORKBENCH_WIDTH,
} from './vr_workbench_layout.js';

/** Leg section (meters). */
const VR_WORKBENCH_LEG = 0.05;

/** Height of the lower stretchers above the floor (meters). */
const VR_WORKBENCH_STRETCHER_Y = 0.14;

/**
 * Adds a box part.
 *
 * @param parts Parts list.
 * @param size Width, height, depth.
 * @param at Center.
 */
function vrWorkbenchLegsBox(
  parts: THREE.BufferGeometry[],
  size: readonly [number, number, number],
  at: readonly [number, number, number],
): void {
  parts.push(new THREE.BoxGeometry(...size).translate(...at));
}

/**
 * Builds the bench's legs as one geometry, from the floor (y 0) up to the
 * underside of the top: four square legs with feet and a lower frame of
 * stretchers. The model stretches it in height when the top is lifted.
 *
 * @returns Merged geometry.
 */
export function vrWorkbenchLegsGeometry(): THREE.BufferGeometry {
  const height = VR_WORKBENCH_TOP_HEIGHT - VR_WORKBENCH_TOP_THICKNESS;
  const x = VR_WORKBENCH_WIDTH / 2.2;
  const z = VR_WORKBENCH_DEPTH / 2.4;
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      vrWorkbenchLegsBox(parts, [VR_WORKBENCH_LEG, height, VR_WORKBENCH_LEG], [sx * x, height / 2, sz * z]);
      vrWorkbenchLegsBox(parts, [VR_WORKBENCH_LEG + 0.02, 0.015, VR_WORKBENCH_LEG + 0.02], [sx * x, 0.0075, sz * z]);
    }
  for (const sz of [-1, 1]) vrWorkbenchLegsBox(parts, [x * 2, 0.03, 0.03], [0, VR_WORKBENCH_STRETCHER_Y, sz * z]);
  for (const sx of [-1, 1]) vrWorkbenchLegsBox(parts, [0.03, 0.03, z * 2], [sx * x, VR_WORKBENCH_STRETCHER_Y, 0]);
  const merged = mergeGeometries(parts) ?? new THREE.BufferGeometry();
  parts.forEach((part) => part.dispose());
  return merged;
}
