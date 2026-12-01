import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { PHYSICS_LEVEL_GROUPS_LEVEL_QUERY } from '@/physics/level/physics_level_collision_groups.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import {
  PLAYER_GRAVITY_FIELD_PROBE_HEIGHT_METERS,
  PLAYER_GRAVITY_FIELD_RANGE_METERS,
  PLAYER_GRAVITY_FIELD_SWITCH_MARGIN_METERS,
} from './player_gravity_constants.js';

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
 * Surface gravity of the gravity boots, like the little planets of a space
 * platformer: the level surface nearest to the feet pulls them toward its
 * nearest point, so a jump toward a wall falls onto the wall and a run off the
 * edge of a box curves around it. Within a short margin the surface already
 * pulling keeps pulling, so two surfaces at about the same distance do not take
 * turns.
 */
export class PlayerGravityField {
  private attractor: number | null = null;
  private readonly probe = new THREE.Vector3();
  private readonly sampled: PlayerGravityFieldSample = {
    distance: 0,
    up: new THREE.Vector3(0, 1, 0),
    point: new THREE.Vector3(),
  };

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
   * @returns Sample (reused object), or null when no surface is in range.
   */
  sample(world: PlayerCollisionWorld, feet: THREE.Vector3, bodyUp: THREE.Vector3): PlayerGravityFieldSample | null {
    const rapierWorld = world.syncLevelWorld()?.getRapierWorld();
    if (!rapierWorld) return null;
    this.probe.copy(feet).addScaledVector(bodyUp, PLAYER_GRAVITY_FIELD_PROBE_HEIGHT_METERS);
    const nearest = rapierWorld.projectPoint(this.probe, false, undefined, PHYSICS_LEVEL_GROUPS_LEVEL_QUERY);
    if (!nearest) return this.lost();
    const kept = this.keptProjection(rapierWorld, nearest);
    const point = kept ?? nearest.point;
    const distance = this.probe.distanceTo(point);
    if (distance > PLAYER_GRAVITY_FIELD_RANGE_METERS) return this.lost();
    this.attractor = kept ? this.attractor : nearest.collider.handle;
    return this.write(point, distance, bodyUp);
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
   * Writes the sample for a surface point.
   *
   * @param point Nearest surface point.
   * @param distance Distance from the probe.
   * @param bodyUp Up kept when the probe touches the surface.
   * @returns Sample.
   */
  private write(point: RAPIER.Vector, distance: number, bodyUp: THREE.Vector3): PlayerGravityFieldSample {
    this.sampled.point.set(point.x, point.y, point.z);
    this.sampled.distance = distance;
    if (distance < 1e-5) this.sampled.up.copy(bodyUp);
    else this.sampled.up.subVectors(this.probe, this.sampled.point).divideScalar(distance);
    return this.sampled;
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
