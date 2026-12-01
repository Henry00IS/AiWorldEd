import * as THREE from 'three';
import { PLAYER_MIN_WALKABLE_NORMAL_Y } from '@/player/player_constants.js';
import {
  VR_LOCOMOTION_TELEPORT_ARC_GRAVITY,
  VR_LOCOMOTION_TELEPORT_ARC_MAX_POINTS,
  VR_LOCOMOTION_TELEPORT_ARC_SPEED_METERS_PER_SECOND,
  VR_LOCOMOTION_TELEPORT_ARC_STEP_SECONDS,
  VR_LOCOMOTION_VOID_FLOOR_Y,
  VR_LOCOMOTION_VOID_PROBE_METERS,
} from './vr_locomotion_constants.js';

/** Straight down. */
const VR_TELEPORT_DOWN = new THREE.Vector3(0, -1, 0);

/** Nearest hit of a ray against the level. */
export interface VrTeleportRayHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

/** Casts rays against the level for the teleport arc. */
export interface VrTeleportRaycaster {
  /**
   * Finds the nearest level hit along a ray.
   *
   * @param origin Ray origin.
   * @param direction Unit direction.
   * @param maxDistance Ray length.
   * @returns Hit, or null.
   */
  raycastNearest(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number): VrTeleportRayHit | null;
}

/**
 * The teleport aim: a thrown arc from the hand that falls under gravity until
 * it lands on the level. Landing on ground that can be walked on is a valid
 * target; walls and ceilings are not. The points are kept in one reused array
 * for the arc's line.
 */
export class VrLocomotionTeleportArc {
  readonly points = new Float32Array(VR_LOCOMOTION_TELEPORT_ARC_MAX_POINTS * 3);
  readonly target = new THREE.Vector3();
  pointCount = 0;
  hasHit = false;
  isValid = false;
  private readonly position = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly next = new THREE.Vector3();
  private readonly step = new THREE.Vector3();
  private readonly crossing = new THREE.Vector3();

  /**
   * Traces the arc.
   *
   * @param origin Hand position.
   * @param direction Unit aim direction.
   * @param raycaster Level rays.
   */
  compute(origin: THREE.Vector3, direction: THREE.Vector3, raycaster: VrTeleportRaycaster): void {
    this.position.copy(origin);
    this.velocity.copy(direction).multiplyScalar(VR_LOCOMOTION_TELEPORT_ARC_SPEED_METERS_PER_SECOND);
    this.pointCount = 0;
    this.hasHit = false;
    this.isValid = false;
    this.pointPush(this.position);
    while (this.pointCount < VR_LOCOMOTION_TELEPORT_ARC_MAX_POINTS && !this.hasHit) {
      this.segmentTrace(raycaster);
    }
  }

  /**
   * Advances the arc by one time step, stopping at the first level hit.
   *
   * @param raycaster Level rays.
   */
  private segmentTrace(raycaster: VrTeleportRaycaster): void {
    const seconds = VR_LOCOMOTION_TELEPORT_ARC_STEP_SECONDS;
    this.next.copy(this.position).addScaledVector(this.velocity, seconds);
    this.velocity.y -= VR_LOCOMOTION_TELEPORT_ARC_GRAVITY * seconds;
    const length = this.step.subVectors(this.next, this.position).length();
    const hit = length > 1e-6 ? raycaster.raycastNearest(this.position, this.step.divideScalar(length), length) : null;
    if (hit) return this.landOn(hit);
    if (this.isVoidFloorCrossed(raycaster)) return this.landOnVoidFloor();
    this.position.copy(this.next);
    this.pointPush(this.position);
  }

  /**
   * Ends the arc on a level hit.
   *
   * @param hit Hit.
   */
  private landOn(hit: VrTeleportRayHit): void {
    this.hasHit = true;
    this.isValid = hit.normal.y >= PLAYER_MIN_WALKABLE_NORMAL_Y;
    this.target.copy(hit.point);
    this.pointPush(hit.point);
  }

  /**
   * Tells whether this step drops through the void floor where the level has
   * nothing underneath.
   *
   * @param raycaster Level rays.
   * @returns True when the arc lands on the void floor.
   */
  private isVoidFloorCrossed(raycaster: VrTeleportRaycaster): boolean {
    if (this.position.y < VR_LOCOMOTION_VOID_FLOOR_Y || this.next.y >= VR_LOCOMOTION_VOID_FLOOR_Y) return false;
    const t = (this.position.y - VR_LOCOMOTION_VOID_FLOOR_Y) / (this.position.y - this.next.y);
    this.crossing.lerpVectors(this.position, this.next, t).setY(VR_LOCOMOTION_VOID_FLOOR_Y + 0.05);
    const below = raycaster.raycastNearest(this.crossing, VR_TELEPORT_DOWN, VR_LOCOMOTION_VOID_PROBE_METERS);
    this.crossing.y = VR_LOCOMOTION_VOID_FLOOR_Y;
    return below === null;
  }

  /** Ends the arc on the void floor (a valid spot). */
  private landOnVoidFloor(): void {
    this.hasHit = true;
    this.isValid = true;
    this.target.copy(this.crossing);
    this.pointPush(this.crossing);
  }

  /**
   * Appends a point to the arc.
   *
   * @param point Point.
   */
  private pointPush(point: THREE.Vector3): void {
    if (this.pointCount >= VR_LOCOMOTION_TELEPORT_ARC_MAX_POINTS) return;
    point.toArray(this.points, this.pointCount * 3);
    this.pointCount++;
  }
}
