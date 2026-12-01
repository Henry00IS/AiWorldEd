import * as THREE from 'three';

/**
 * Largest angle from opposite at which two directions count as opposite: the
 * axis across them is too unsteady to pick the way round, so the fallback axis
 * does.
 */
const OPPOSITE_RADIANS = THREE.MathUtils.degToRad(1);
const turnAxis = new THREE.Vector3();
const turnFallback = new THREE.Vector3();

/**
 * Writes the rotation that turns a unit direction toward another by at most an
 * angle, around the axis across both (the shortest way: never more than the
 * angle between them, so 45 degrees apart turns 45 degrees). Opposite (or all
 * but opposite) directions turn around the fallback axis, so the way round is
 * the same every time; given the heading, an up turns over as a roll about it
 * and the heading stays. Without one any axis across them serves.
 *
 * @param from Unit start direction.
 * @param to Unit target direction.
 * @param maxRadians Largest angle turned.
 * @param target Destination rotation.
 * @param fallbackAxis Axis used when the directions are opposite (the heading).
 * @returns The target rotation.
 */
export function playerGravityTurnToward(
  from: THREE.Vector3,
  to: THREE.Vector3,
  maxRadians: number,
  target: THREE.Quaternion,
  fallbackAxis?: THREE.Vector3,
): THREE.Quaternion {
  const angle = from.angleTo(to);
  if (angle < 1e-9 || maxRadians <= 0) return target.identity();
  turnAxis.crossVectors(from, to);
  if (angle > Math.PI - OPPOSITE_RADIANS || turnAxis.lengthSq() < 1e-12)
    playerGravityTurnFallbackAxis(from, fallbackAxis, turnAxis);
  return target.setFromAxisAngle(turnAxis.normalize(), Math.min(angle, maxRadians));
}

/**
 * Writes an axis across a direction for turning it around: the fallback when it
 * is across, else whichever world axis is most across.
 *
 * @param direction Unit direction.
 * @param fallbackAxis Preferred axis, or undefined.
 * @param target Destination axis (not normalized).
 */
function playerGravityTurnFallbackAxis(
  direction: THREE.Vector3,
  fallbackAxis: THREE.Vector3 | undefined,
  target: THREE.Vector3,
): void {
  if (fallbackAxis) {
    target.copy(fallbackAxis).addScaledVector(direction, -fallbackAxis.dot(direction));
    if (target.lengthSq() > 1e-12) return;
  }
  turnFallback.set(Math.abs(direction.x) < 0.9 ? 1 : 0, Math.abs(direction.x) < 0.9 ? 0 : 1, 0);
  target.crossVectors(direction, turnFallback);
}

/**
 * Writes a direction with its part along an axis removed, at unit length.
 *
 * @param direction Direction.
 * @param axis Unit axis.
 * @param target Destination (may be the direction).
 * @returns The target, or a zero vector when the direction lies along the axis.
 */
export function playerGravityAcross(
  direction: THREE.Vector3,
  axis: THREE.Vector3,
  target: THREE.Vector3,
): THREE.Vector3 {
  const along = direction.dot(axis);
  target.copy(direction).addScaledVector(axis, -along);
  const length = target.length();
  return length < 1e-9 ? target.set(0, 0, 0) : target.divideScalar(length);
}
