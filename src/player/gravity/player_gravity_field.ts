import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { PHYSICS_LEVEL_GROUPS_LEVEL_QUERY } from '@/physics/level/physics_level_collision_groups.js';
import type { PhysicsLevelWorld } from '@/physics/level/physics_level_world.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import { PLAYER_COLLIDER_HEIGHT_METERS, PLAYER_COLLIDER_RADIUS_METERS } from '@/player/player_constants.js';
import {
  PLAYER_GRAVITY_FIELD_PROBE_HEIGHT_METERS,
  PLAYER_GRAVITY_FIELD_HOLD_METERS,
  PLAYER_GRAVITY_FIELD_RANGE_METERS,
  PLAYER_GRAVITY_FIELD_SWITCH_MARGIN_METERS,
} from './player_gravity_constants.js';
import {
  type PlayerGravityHeading,
  playerGravityHeadingReach,
  playerGravityHeadingScore,
} from './player_gravity_heading.js';

/** Gap between a surface and the feet of the player standing on it (fit test). */
const FIT_LIFT_METERS = 0.05;
/**
 * Share of the capsule's radius that must have room (a little slack for
 * grazing).
 */
const FIT_RADIUS_SHARE = 0.95;
/**
 * Cosine of the largest turn an edge's own pull may ask of the body: an edge
 * carries a body already turning around it (an outer edge); one met at a slant
 * (a stair nose) pulls along the normal of its face instead.
 */
const EDGE_FOLLOW_COS = Math.cos(THREE.MathUtils.degToRad(20));
/**
 * Cosine of the turn beyond which a surface the body flies away from (scoring
 * beyond the reach) pulls nothing: it would tip the body toward something left
 * behind, like the wall below a ledge jumped off.
 */
const TURN_AWAY_COS = Math.cos(THREE.MathUtils.degToRad(45));
/** Scratch center of the fit test's sphere. */
const fitCenter = new THREE.Vector3();
/** Scratch direction from the probe to the surface. */
const toSurface = new THREE.Vector3();

/**
 * Returns whether the player's capsule fits standing on a surface point with a
 * given up (nothing of the level in the way), so stair risers, little lips and
 * inner corners attract nothing.
 *
 * @param world Collision world.
 * @param point Point on the surface.
 * @param up Unit up the surface gives.
 * @returns True when the capsule has room there.
 */
export function playerGravityFits(world: PlayerCollisionWorld, point: THREE.Vector3, up: THREE.Vector3): boolean {
  const radius = PLAYER_COLLIDER_RADIUS_METERS * FIT_RADIUS_SHARE;
  fitCenter.copy(point).addScaledVector(up, radius + FIT_LIFT_METERS);
  const length = PLAYER_COLLIDER_HEIGHT_METERS - PLAYER_COLLIDER_RADIUS_METERS * 2;
  return world.castSphere(fitCenter, up, radius, length) === null;
}

/** The surface attracting the boots: how far, which way is up, and where. */
export interface PlayerGravityFieldSample {
  /** Distance from the probe point to the surface in meters. */
  distance: number;
  /** Unit direction from the surface toward the feet (the up it makes). */
  up: THREE.Vector3;
  /** Nearest point on the surface. */
  point: THREE.Vector3;
}

/**
 * A surface that may pull, with the collider it belongs to and how likely it is
 * wanted.
 */
interface PlayerGravityFieldCandidate extends PlayerGravityFieldSample {
  /** Rapier collider handle. */
  handle: number;
  /** Score from {@link playerGravityHeadingScore} (lower wins). */
  score: number;
}

/**
 * Creates an empty candidate.
 *
 * @returns Candidate.
 */
function createCandidate(): PlayerGravityFieldCandidate {
  return { distance: 0, up: new THREE.Vector3(0, 1, 0), point: new THREE.Vector3(), handle: -1, score: Infinity };
}

/**
 * Surface gravity of the gravity boots, like the little planets of a space
 * platformer: a level surface near the feet pulls them toward it, so a jump
 * toward a wall falls onto the wall and a run off the edge of a box curves
 * around it. Of the surfaces in reach (the nearest one, and the ones the body
 * flies toward or the player looks at while flying toward them) the likeliest
 * wanted pulls: near, ahead of the motion and looked at beats one being left
 * behind, and one the body flies away from fast does not tip the body. The
 * surface already pulling keeps pulling within a short margin, so two surfaces
 * do not take turns, and a little beyond the range. A surface the player would
 * not fit on (a stair riser, a small lip) pulls nothing, and an edge met at a
 * slant (a stair nose) pulls like the face beside it.
 */
export class PlayerGravityField {
  private attractor: number | null = null;
  private ray: RAPIER.Ray | null = null;
  private readonly probe = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly trial = createCandidate();
  private readonly best = createCandidate();

  /** Forgets which surface pulled last. */
  forget(): void {
    this.attractor = null;
  }

  /**
   * Finds the surface pulling the feet.
   *
   * @param world Collision world.
   * @param feet Feet position.
   * @param bodyUp Unit up of the body (the probe point sits a little along it).
   * @param heading Where the body flies and the player looks, or null to take
   *   the nearest surface.
   * @returns Sample (reused object), or null when no surface is in range.
   */
  sample(
    world: PlayerCollisionWorld,
    feet: THREE.Vector3,
    bodyUp: THREE.Vector3,
    heading: PlayerGravityHeading | null = null,
  ): PlayerGravityFieldSample | null {
    const level = world.syncLevelWorld();
    if (!level) return null;
    this.probe.copy(feet).addScaledVector(bodyUp, PLAYER_GRAVITY_FIELD_PROBE_HEIGHT_METERS);
    this.best.score = Infinity;
    this.nearestTry(world, level.getRapierWorld(), bodyUp, heading);
    if (heading) {
      this.aheadTry(world, level, heading.velocity, bodyUp, heading);
      this.aheadTry(world, level, heading.look, bodyUp, heading);
    }
    if (this.best.score === Infinity) return this.lost();
    this.attractor = this.best.handle;
    return this.best;
  }

  /**
   * Offers the nearest surface, or the one that pulled last while it is not
   * clearly farther.
   *
   * @param world Collision world.
   * @param rapierWorld Rapier world.
   * @param bodyUp Unit up of the body.
   * @param heading Heading, or null.
   */
  private nearestTry(
    world: PlayerCollisionWorld,
    rapierWorld: RAPIER.World,
    bodyUp: THREE.Vector3,
    heading: PlayerGravityHeading | null,
  ): void {
    const nearest = rapierWorld.projectPoint(this.probe, false, undefined, PHYSICS_LEVEL_GROUPS_LEVEL_QUERY);
    if (!nearest) return;
    const kept = this.keptProjection(rapierWorld, nearest);
    this.write(
      kept ?? nearest.point,
      bodyUp,
      kept && this.attractor !== null ? this.attractor : nearest.collider.handle,
    );
    if (this.trial.distance <= this.reach()) this.offer(world, bodyUp, heading, false);
  }

  /**
   * Returns how far a surface may be and still pull: the range, held a little
   * farther while a surface pulls.
   *
   * @returns Reach in meters.
   */
  private reach(): number {
    return PLAYER_GRAVITY_FIELD_RANGE_METERS + (this.attractor === null ? 0 : PLAYER_GRAVITY_FIELD_HOLD_METERS);
  }

  /**
   * Offers the surface straight along a direction (the flight, or the look)
   * when the body would reach it within the next moments.
   *
   * @param world Collision world.
   * @param level Level physics world.
   * @param along Direction to look along (any length).
   * @param bodyUp Unit up of the body.
   * @param heading Heading.
   */
  private aheadTry(
    world: PlayerCollisionWorld,
    level: PhysicsLevelWorld,
    along: THREE.Vector3,
    bodyUp: THREE.Vector3,
    heading: PlayerGravityHeading,
  ): void {
    if (along.lengthSq() < 1e-6) return;
    const direction = this.direction.copy(along).normalize();
    const reach = playerGravityHeadingReach(heading, direction);
    if (reach <= PLAYER_GRAVITY_FIELD_RANGE_METERS) return;
    const hit = this.cast(level, direction, reach);
    if (!hit) return;
    this.trial.point.copy(this.probe).addScaledVector(direction, hit.timeOfImpact);
    this.trial.distance = hit.timeOfImpact;
    this.trial.up.set(hit.normal.x, hit.normal.y, hit.normal.z).normalize();
    if (this.trial.up.dot(direction) > 0) this.trial.up.negate();
    this.trial.handle = hit.collider.handle;
    this.offer(world, bodyUp, heading, true);
  }

  /**
   * Casts a ray from the probe against the level.
   *
   * @param level Level physics world.
   * @param direction Unit direction.
   * @param reach Longest distance.
   * @returns Hit with its normal, or null.
   */
  private cast(
    level: PhysicsLevelWorld,
    direction: THREE.Vector3,
    reach: number,
  ): RAPIER.RayColliderIntersection | null {
    this.ray ??= new (level.getRapier().Ray)({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    this.ray.origin = { x: this.probe.x, y: this.probe.y, z: this.probe.z };
    this.ray.dir = { x: direction.x, y: direction.y, z: direction.z };
    const rapierWorld = level.getRapierWorld();
    return rapierWorld.castRayAndGetNormal(this.ray, reach, false, undefined, PHYSICS_LEVEL_GROUPS_LEVEL_QUERY);
  }

  /**
   * Scores the trial surface and keeps it when it fits the player and beats the
   * best so far.
   *
   * @param world Collision world.
   * @param bodyUp Unit up of the body.
   * @param heading Heading, or null.
   * @param onFace Whether the trial's up already is its face's normal.
   */
  private offer(
    world: PlayerCollisionWorld,
    bodyUp: THREE.Vector3,
    heading: PlayerGravityHeading | null,
    onFace: boolean,
  ): void {
    const trial = this.trial;
    if (!(onFace || this.faceUp(world, trial, bodyUp)) || !playerGravityFits(world, trial.point, trial.up)) return;
    const kept = trial.handle === this.attractor ? PLAYER_GRAVITY_FIELD_SWITCH_MARGIN_METERS : 0;
    toSurface.copy(trial.up).negate();
    trial.score = playerGravityHeadingScore(heading, toSurface, trial.distance) - kept;
    if (trial.score >= this.best.score || (trial.score > this.reach() && trial.up.dot(bodyUp) < TURN_AWAY_COS)) return;
    this.best.point.copy(trial.point);
    this.best.up.copy(trial.up);
    this.best.distance = trial.distance;
    this.best.handle = trial.handle;
    this.best.score = trial.score;
  }

  /**
   * Returns the nearest point of the surface that pulled last when it is not
   * clearly farther than the nearest surface.
   *
   * @param rapierWorld Rapier world.
   * @param nearest Nearest surface overall.
   * @returns Point on the previous surface, or null to switch.
   */
  private keptProjection(rapierWorld: RAPIER.World, nearest: RAPIER.PointColliderProjection): RAPIER.Vector | null {
    if (this.attractor === null || this.attractor === nearest.collider.handle) return null;
    const previous = rapierWorld.getCollider(this.attractor);
    const projection = previous?.projectPoint(this.probe, false) ?? null;
    if (!projection) return null;
    const nearestDistance = this.probe.distanceTo(nearest.point);
    const keptDistance = this.probe.distanceTo(projection.point);
    return keptDistance <= nearestDistance + PLAYER_GRAVITY_FIELD_SWITCH_MARGIN_METERS ? projection.point : null;
  }

  /**
   * Turns the pull of an edge or a corner met at a slant to the normal of the
   * face hit there, so a stair nose pulls like its tread or its riser.
   *
   * @param world Collision world.
   * @param sampled Sample (its up may change).
   * @param bodyUp Unit up of the body.
   * @returns False when no face is hit.
   */
  private faceUp(world: PlayerCollisionWorld, sampled: PlayerGravityFieldSample, bodyUp: THREE.Vector3): boolean {
    if (sampled.distance < 1e-5 || sampled.up.dot(bodyUp) >= EDGE_FOLLOW_COS) return true;
    toSurface.copy(sampled.up).negate();
    const hit = world.raycastNearest(this.probe, toSurface, sampled.distance + 0.05);
    if (!hit || hit.normal.dot(sampled.up) <= 0) return false;
    sampled.up.copy(hit.normal).normalize();
    return true;
  }

  /**
   * Writes the trial for a surface point nearest to the probe.
   *
   * @param point Surface point.
   * @param bodyUp Up kept when the probe touches the surface.
   * @param handle Collider handle of the surface.
   */
  private write(point: RAPIER.Vector, bodyUp: THREE.Vector3, handle: number): void {
    const trial = this.trial;
    trial.point.set(point.x, point.y, point.z);
    trial.distance = this.probe.distanceTo(trial.point);
    trial.handle = handle;
    if (trial.distance < 1e-5) trial.up.copy(bodyUp);
    else trial.up.subVectors(this.probe, trial.point).divideScalar(trial.distance);
  }

  /**
   * Forgets the surface and reports none.
   *
   * @returns Null.
   */
  private lost(): null {
    this.attractor = null;
    return null;
  }
}
