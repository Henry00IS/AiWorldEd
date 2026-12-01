import * as THREE from 'three';
import type { BoundsFace } from '@/types/bounds_face.js';
import type { DataOrientedBounds } from './builder_oriented_bounds.js';
import {
  computeOneSidedMeshResize,
  computeOneSidedMultiMeshResize,
  MeshBoundsResizeResult,
  MIN_BOUNDS_HALF_EXTENT_FREE,
} from './bounds_resize_math.js';
import {
  localPositionToWorld,
  localQuaternionToWorld,
  worldPositionToLocal,
} from '@/transform/core/transform_parent_space.js';

/** Inputs for one object's one-sided bounds resize. */
export interface BoundsResizeObjectRequest {
  object: THREE.Object3D;
  startLocalPosition: THREE.Vector3;
  startScale: THREE.Vector3;
  startBounds: DataOrientedBounds;
  face: BoundsFace;
  deltaAlongNormal: number;
  minHalfExtent?: number;
  multi: boolean;
}

/**
 * Computes the local position and scale of one object after a one-sided bounds
 * resize. The bounds and face travel are world-space, the object pose is
 * relative to its parent, so the start position is lifted to world space,
 * resized there, and written back through the parent's inverse. Objects inside
 * moved, rotated, or scaled groups keep their opposite face in place.
 *
 * @param request Object, start pose, bounds, face, and travel.
 * @returns New local position and scale.
 */
export function computeBoundsResizeObjectLocalPose(request: BoundsResizeObjectRequest): MeshBoundsResizeResult {
  const startWorldPosition = localPositionToWorld(request.object, request.startLocalPosition);
  const worldResult = computeBoundsResizeWorldPose(request, startWorldPosition);
  return {
    position: worldPositionToLocal(request.object, worldResult.position),
    scale: worldResult.scale,
  };
}

/**
 * Runs the single or multi selection resize math on a world start position.
 *
 * @param request Resize request.
 * @param startWorldPosition Object origin in world space at drag start.
 * @returns World origin and local scale after the resize.
 */
function computeBoundsResizeWorldPose(
  request: BoundsResizeObjectRequest,
  startWorldPosition: THREE.Vector3,
): MeshBoundsResizeResult {
  const minHalfExtent = request.minHalfExtent ?? MIN_BOUNDS_HALF_EXTENT_FREE;
  const { startScale, startBounds, face, deltaAlongNormal } = request;
  if (!request.multi) {
    return computeOneSidedMeshResize(
      startWorldPosition,
      startScale,
      startBounds,
      face,
      deltaAlongNormal,
      minHalfExtent,
    );
  }
  const meshWorldQuaternion = localQuaternionToWorld(request.object, request.object.quaternion);
  return computeOneSidedMultiMeshResize(
    startWorldPosition,
    startScale,
    startBounds,
    face,
    deltaAlongNormal,
    minHalfExtent,
    meshWorldQuaternion,
  );
}
