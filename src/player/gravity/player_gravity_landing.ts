import * as THREE from 'three';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import { PLAYER_COLLIDER_RADIUS_METERS } from '@/player/player_constants.js';
import {
  PLAYER_GRAVITY_LANDING_LOOKAHEAD_SECONDS,
  PLAYER_GRAVITY_LANDING_STEPS,
  PLAYER_GRAVITY_RIGHTING_LEAD,
  PLAYER_GRAVITY_RIGHTING_MAX_RADIANS_PER_SECOND,
  PLAYER_GRAVITY_RIGHTING_MIN_RADIANS_PER_SECOND,
} from './player_gravity_constants.js';

const landingFrom = new THREE.Vector3();
const landingTo = new THREE.Vector3();
const landingDirection = new THREE.Vector3();

/**
 * Predicts when a falling body lands: follows its arc under a constant
 * acceleration in short pieces and sweeps a ball the width of the body (its
 * lowest part, against the pull) along each piece.
 *
 * @param world Collision world.
 * @param feet Feet position.
 * @param velocity Body velocity.
 * @param acceleration Constant acceleration (gravity, not zero).
 * @returns Seconds until the first touch, or null when nothing is hit within
 *   the look-ahead.
 */
export function playerGravityLandingSeconds(
  world: PlayerCollisionWorld,
  feet: THREE.Vector3,
  velocity: THREE.Vector3,
  acceleration: THREE.Vector3,
): number | null {
  const step = PLAYER_GRAVITY_LANDING_LOOKAHEAD_SECONDS / PLAYER_GRAVITY_LANDING_STEPS;
  landingFrom.copy(feet).addScaledVector(acceleration, -PLAYER_COLLIDER_RADIUS_METERS / acceleration.length());
  for (let index = 0; index < PLAYER_GRAVITY_LANDING_STEPS; index++) {
    const hitFraction = playerGravityLandingPiece(world, velocity, acceleration, index * step, step);
    if (hitFraction !== null) return (index + hitFraction) * step;
  }
  return null;
}

/**
 * Sweeps the ball along one piece of the arc from landingFrom and moves
 * landingFrom to the piece's end.
 *
 * @param world Collision world.
 * @param velocity Start velocity of the arc.
 * @param acceleration Acceleration.
 * @param startTime Time at the start of the piece.
 * @param step Duration of the piece.
 * @returns Part of the piece travelled before the hit, or null when clear.
 */
function playerGravityLandingPiece(
  world: PlayerCollisionWorld,
  velocity: THREE.Vector3,
  acceleration: THREE.Vector3,
  startTime: number,
  step: number,
): number | null {
  const endTime = startTime + step;
  landingTo
    .copy(landingFrom)
    .addScaledVector(velocity, step)
    .addScaledVector(acceleration, 0.5 * (endTime * endTime - startTime * startTime));
  const length = landingDirection.subVectors(landingTo, landingFrom).length();
  if (length < 1e-6) return null;
  landingDirection.divideScalar(length);
  const hit = world.castSphere(landingFrom, landingDirection, PLAYER_COLLIDER_RADIUS_METERS, length);
  landingFrom.copy(landingTo);
  return hit ? hit.distance / length : null;
}

/**
 * Returns how fast a falling body turns upright so it is upright a while before
 * it lands: the remaining angle over part of the time to the landing, kept
 * between a calm and a quick turn.
 *
 * @param remainingRadians Angle still to turn.
 * @param landingSeconds Predicted time to the landing, or null when unknown.
 * @returns Turn rate in radians per second.
 */
export function playerGravityRightingRate(remainingRadians: number, landingSeconds: number | null): number {
  if (landingSeconds === null) return PLAYER_GRAVITY_RIGHTING_MIN_RADIANS_PER_SECOND;
  const rate = remainingRadians / Math.max(1e-3, landingSeconds * PLAYER_GRAVITY_RIGHTING_LEAD);
  return THREE.MathUtils.clamp(
    rate,
    PLAYER_GRAVITY_RIGHTING_MIN_RADIANS_PER_SECOND,
    PLAYER_GRAVITY_RIGHTING_MAX_RADIANS_PER_SECOND,
  );
}
