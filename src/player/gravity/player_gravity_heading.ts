import * as THREE from 'three';
import { PLAYER_GRAVITY_FIELD_RANGE_METERS } from './player_gravity_constants.js';

/**
 * Seconds of travel ahead within which a surface the body flies toward counts
 * as near (time to contact), and its distance shrinks by that much travel.
 */
const AHEAD_SECONDS = 0.3;
/**
 * Meters taken off the distance of a surface looked straight at while moving
 * toward it.
 */
const LOOK_METERS = 1;

/**
 * Where the body flies and where the player looks, to pick the surface they
 * most likely want.
 */
export interface PlayerGravityHeading {
  /** Body velocity. */
  velocity: THREE.Vector3;
  /** Unit look direction. */
  look: THREE.Vector3;
}

/**
 * Creates a heading at rest looking ahead.
 *
 * @returns Heading.
 */
export function createPlayerGravityHeading(): PlayerGravityHeading {
  return { velocity: new THREE.Vector3(), look: new THREE.Vector3(0, 0, 1) };
}

/**
 * Returns how far a surface may be and still pull: the range, plus the travel
 * of the next moments toward it.
 *
 * @param heading Heading.
 * @param direction Unit direction from the body to the surface.
 * @returns Reach in meters.
 */
export function playerGravityHeadingReach(heading: PlayerGravityHeading, direction: THREE.Vector3): number {
  return PLAYER_GRAVITY_FIELD_RANGE_METERS + Math.max(0, heading.velocity.dot(direction)) * AHEAD_SECONDS;
}

/**
 * Scores a candidate surface, lower is likelier wanted: its distance, less the
 * travel toward it over the next moments (more for one moved away from), less a
 * bonus when the player looks at it while moving toward it.
 *
 * @param heading Heading, or null to rank by distance alone.
 * @param direction Unit direction from the body to the surface.
 * @param distance Distance to the surface.
 * @returns Score in meters.
 */
export function playerGravityHeadingScore(
  heading: PlayerGravityHeading | null,
  direction: THREE.Vector3,
  distance: number,
): number {
  if (!heading) return distance;
  const closing = heading.velocity.dot(direction);
  const looked = closing > 0 ? Math.max(0, heading.look.dot(direction)) * LOOK_METERS : 0;
  return distance - closing * AHEAD_SECONDS - looked;
}
