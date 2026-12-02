import * as THREE from 'three';
import { CsgOperation } from '@/csg/csg_operation.js';
import { CsgPolygon } from '@/csg/csg_polygon.js';

/** What one operand looked like when its polygons were taken. */
interface CsgMeshBooleanOperandStamp {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positionVersion: number;
  matrixWorld: THREE.Matrix4;
}

/** A mesh boolean running off the main thread. */
export interface CsgMeshBooleanJob {
  operation: CsgOperation;
  resultName: string;
  color: number;
  /** Input polygons of A then B, indexed by source slot. */
  sources: CsgPolygon[];
  operandA: CsgMeshBooleanOperandStamp;
  operandB: CsgMeshBooleanOperandStamp;
}

/**
 * Records an operand's geometry, edit count and placement.
 *
 * @param mesh Operand mesh with a current world matrix.
 * @returns Operand stamp.
 */
export function csgMeshBooleanOperandStamp(mesh: THREE.Mesh): CsgMeshBooleanOperandStamp {
  return {
    mesh,
    geometry: mesh.geometry,
    positionVersion: csgMeshBooleanPositionVersion(mesh.geometry),
    matrixWorld: mesh.matrixWorld.clone(),
  };
}

/**
 * Whether both operands are still in the world, unedited and unmoved, so a
 * result computed from them still applies.
 *
 * @param job Running job.
 * @param world Scene world root.
 * @returns True when the result may be committed.
 */
export function csgMeshBooleanJobIsCurrent(job: CsgMeshBooleanJob, world: THREE.Object3D): boolean {
  return csgMeshBooleanOperandIsCurrent(job.operandA, world) && csgMeshBooleanOperandIsCurrent(job.operandB, world);
}

/**
 * Whether one operand is still in the world, unedited and unmoved.
 *
 * @param stamp Operand stamp.
 * @param world Scene world root.
 * @returns True when unchanged.
 */
function csgMeshBooleanOperandIsCurrent(stamp: CsgMeshBooleanOperandStamp, world: THREE.Object3D): boolean {
  const mesh = stamp.mesh;
  if (!csgMeshBooleanIsInside(mesh, world)) return false;
  if (mesh.geometry !== stamp.geometry) return false;
  if (csgMeshBooleanPositionVersion(mesh.geometry) !== stamp.positionVersion) return false;
  mesh.updateMatrixWorld(true);
  return mesh.matrixWorld.equals(stamp.matrixWorld);
}

/**
 * Whether an object sits under a root.
 *
 * @param object Object to look up.
 * @param root Root to find.
 * @returns True when the root is an ancestor.
 */
function csgMeshBooleanIsInside(object: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let parent = object.parent; parent !== null; parent = parent.parent) {
    if (parent === root) return true;
  }
  return false;
}

/**
 * Returns the edit count of a geometry's positions.
 *
 * @param geometry Geometry.
 * @returns Position attribute version, or -1 without positions.
 */
function csgMeshBooleanPositionVersion(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position');
  return position instanceof THREE.BufferAttribute ? position.version : -1;
}
