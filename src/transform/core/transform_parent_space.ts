import * as THREE from 'three';

const scratchLinearInverse = new THREE.Matrix3();
const scratchParentInverse = new THREE.Matrix4();

/**
 * Returns the world matrix of an object's parent, refreshed up the ancestor
 * chain, or null when the object has no parent or the parent sits exactly at
 * the world origin with no rotation or scale (local equals world).
 *
 * @param object Object whose parent space is needed.
 * @returns Parent world matrix, or null when parent space is world space.
 */
export function resolveParentWorldMatrix(object: THREE.Object3D): THREE.Matrix4 | null {
  const parent = object.parent;
  if (!parent) return null;
  parent.updateWorldMatrix(true, false);
  const matrix = parent.matrixWorld;
  return isExactIdentity(matrix) ? null : matrix;
}

/**
 * Converts a local (parent-space) position of an object into world space.
 *
 * @param object Object the position belongs to.
 * @param localPosition Position in the object's parent space.
 * @returns New world-space position.
 */
export function localPositionToWorld(object: THREE.Object3D, localPosition: THREE.Vector3): THREE.Vector3 {
  const matrix = resolveParentWorldMatrix(object);
  if (!matrix) return localPosition.clone();
  return localPosition.clone().applyMatrix4(matrix);
}

/**
 * Converts a world-space position into an object's parent space so it can be
 * written to `object.position`. A parent that only translates subtracts its
 * offset directly so grid values stay exact.
 *
 * @param object Object the position will be written to.
 * @param worldPosition World-space position.
 * @returns New position in the object's parent space.
 */
export function worldPositionToLocal(object: THREE.Object3D, worldPosition: THREE.Vector3): THREE.Vector3 {
  const matrix = resolveParentWorldMatrix(object);
  if (!matrix) return worldPosition.clone();
  if (isTranslationOnly(matrix)) {
    const elements = matrix.elements;
    return new THREE.Vector3(
      worldPosition.x - elements[12]!,
      worldPosition.y - elements[13]!,
      worldPosition.z - elements[14]!,
    );
  }
  return worldPosition.clone().applyMatrix4(scratchParentInverse.copy(matrix).invert());
}

/**
 * Converts a world-space displacement into the matching displacement of an
 * object's local position (undoes the parents' rotation and scale; parent
 * translation does not affect a displacement).
 *
 * @param object Object that will be displaced.
 * @param worldDelta Displacement in world space.
 * @returns New displacement in the object's parent space.
 */
export function worldDeltaToLocal(object: THREE.Object3D, worldDelta: THREE.Vector3): THREE.Vector3 {
  const matrix = resolveParentWorldMatrix(object);
  if (!matrix || isTranslationOnly(matrix)) return worldDelta.clone();
  return worldDelta.clone().applyMatrix3(scratchLinearInverse.setFromMatrix4(matrix).invert());
}

/**
 * Returns an object's world orientation from its parent's world orientation and
 * a given local quaternion (the local pose at drag start).
 *
 * @param object Object whose parent orientation is read.
 * @param localQuaternion Local quaternion of the object.
 * @returns New world quaternion.
 */
export function localQuaternionToWorld(object: THREE.Object3D, localQuaternion: THREE.Quaternion): THREE.Quaternion {
  const parent = object.parent;
  if (!parent) return localQuaternion.clone();
  parent.updateWorldMatrix(true, false);
  const parentQuaternion = new THREE.Quaternion();
  parent.matrixWorld.decompose(new THREE.Vector3(), parentQuaternion, new THREE.Vector3());
  return parentQuaternion.multiply(localQuaternion);
}

/**
 * Returns whether a matrix is exactly the identity.
 *
 * @param matrix Matrix to test.
 * @returns True when local space equals world space under this matrix.
 */
function isExactIdentity(matrix: THREE.Matrix4): boolean {
  const elements = matrix.elements;
  return isTranslationOnly(matrix) && elements[12] === 0 && elements[13] === 0 && elements[14] === 0;
}

/** Matrix element indices of the linear part plus the projective row. */
const LINEAR_AND_PROJECTIVE_ELEMENT_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15];

/** Identity values for {@link LINEAR_AND_PROJECTIVE_ELEMENT_INDICES}. */
const IDENTITY_LINEAR_AND_PROJECTIVE_ELEMENTS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1];

/**
 * Returns whether a matrix has an exactly identity linear part (only
 * translation).
 *
 * @param matrix Matrix to test.
 * @returns True when rotation and scale are exactly identity.
 */
function isTranslationOnly(matrix: THREE.Matrix4): boolean {
  const elements = matrix.elements;
  return LINEAR_AND_PROJECTIVE_ELEMENT_INDICES.every(
    (elementIndex, slot) => elements[elementIndex] === IDENTITY_LINEAR_AND_PROJECTIVE_ELEMENTS[slot],
  );
}
