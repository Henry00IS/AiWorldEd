import * as THREE from 'three';
import type { SolidBrushInstance } from './solid_brush_instance.js';

/** Largest matrix element difference from identity that counts as identity. */
const SOLID_BRUSH_REBASE_IDENTITY_TOLERANCE = 1e-9;

/**
 * Returns whether a matrix is the identity within the rebase tolerance.
 *
 * @param matrix Candidate matrix.
 * @returns True when no rebase is needed.
 */
export function solidBrushRebaseIsIdentity(matrix: THREE.Matrix4): boolean {
  const identity = new THREE.Matrix4().elements;
  return matrix.elements.every(
    (value, index) => Math.abs(value - (identity[index] ?? 0)) <= SOLID_BRUSH_REBASE_IDENTITY_TOLERANCE,
  );
}

/**
 * Moves a brush's local geometry by a matrix while every face keeps projecting
 * the same texture coordinates at each moved vertex: each face surface becomes
 * explicit and its UV matrix absorbs the inverse, so uv' (M v) = uv (v).
 *
 * @param instance Brush whose geometry and surfaces change.
 * @param matrix Affine, orientation-preserving map applied to local vertices.
 */
export function solidBrushInstanceRebase(instance: SolidBrushInstance, matrix: THREE.Matrix4): void {
  const inverse = matrix.clone().invert();
  const surfaceIndices = new Set(instance.brush.faces.map((face) => face.surfaceIndex));
  const surfaces = [...surfaceIndices].map((surfaceIndex) => ({
    surfaceIndex,
    surface: instance.getFaceSurface(surfaceIndex),
  }));
  instance.brush.transformVertices(matrix);
  for (const { surfaceIndex, surface } of surfaces) {
    instance.setFaceSurface(surfaceIndex, { ...surface, uv: surface.uv.multiplyMatrix4(inverse) });
  }
}
