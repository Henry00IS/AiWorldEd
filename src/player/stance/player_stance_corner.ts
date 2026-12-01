import * as THREE from 'three';
import {
  PLAYER_STANCE_CORNER_SECONDS,
  PLAYER_STANCE_CORNER_SPEED_METERS_PER_SECOND,
} from './player_stance_constants.js';

const PATH_SAMPLES = 8;

/** One end of a turn around a corner: the feet and the wall faced. */
export interface PlayerStanceCornerEnd {
  /** Hanging feet position. */
  feet: THREE.Vector3;
  /** Unit level outward normal of the wall. */
  normal: THREE.Vector3;
  /** Point on the wall. */
  wall: THREE.Vector3;
}

/**
 * Turning around a corner while hanging from a ledge: the feet swing on an arc
 * about the corner (where the two walls meet) from in front of one wall to in
 * front of the other, and the body turns with them, so the move is smooth
 * instead of a snap (remote viewers see the same arc through the synced
 * position and yaw). Outside corners swing around the outside, inside corners
 * through the open corner.
 */
export class PlayerStanceCorner {
  private readonly pivot = new THREE.Vector3();
  private fromAngle = 0;
  private turnAngle = 0;
  private fromRadius = 0;
  private toRadius = 0;
  private fromY = 0;
  private toY = 0;
  private fromYaw = 0;
  private turnYaw = 0;
  private seconds = PLAYER_STANCE_CORNER_SECONDS;
  private progress = 1;

  /**
   * Starts a turn from one wall's hanging spot to another's.
   *
   * @param from Where the body hangs now.
   * @param to Where it hangs around the corner.
   */
  start(from: PlayerStanceCornerEnd, to: PlayerStanceCornerEnd): void {
    playerStanceCornerPivot(from, to, this.pivot);
    this.fromAngle = Math.atan2(from.feet.z - this.pivot.z, from.feet.x - this.pivot.x);
    const toAngle = Math.atan2(to.feet.z - this.pivot.z, to.feet.x - this.pivot.x);
    this.turnAngle = playerStanceCornerSweep(this.fromAngle, toAngle, from.normal, to.normal);
    this.fromRadius = Math.hypot(from.feet.x - this.pivot.x, from.feet.z - this.pivot.z);
    this.toRadius = Math.hypot(to.feet.x - this.pivot.x, to.feet.z - this.pivot.z);
    [this.fromY, this.toY] = [from.feet.y, to.feet.y];
    this.fromYaw = Math.atan2(-from.normal.x, -from.normal.z);
    this.turnYaw = playerStanceCornerWrap(Math.atan2(-to.normal.x, -to.normal.z) - this.fromYaw);
    const arc = Math.abs(this.turnAngle) * (this.fromRadius + this.toRadius) * 0.5;
    const least = (PLAYER_STANCE_CORNER_SECONDS * Math.abs(this.turnYaw)) / (Math.PI / 2);
    this.seconds = Math.max(least, arc / PLAYER_STANCE_CORNER_SPEED_METERS_PER_SECOND, 1e-3);
    this.progress = 0;
  }

  /**
   * Returns whether a turn is under way.
   *
   * @returns True while turning.
   */
  isTurning(): boolean {
    return this.progress < 1;
  }

  /** Ends any turn at once (letting go, a new grab). */
  stop(): void {
    this.progress = 1;
  }

  /**
   * Moves the turn on by a step and writes where the body is and faces.
   *
   * @param deltaSeconds Step in seconds.
   * @param feet Feet position written.
   * @param facing Level direction the body faces, written.
   */
  step(deltaSeconds: number, feet: THREE.Vector3, facing: THREE.Vector3): void {
    this.progress = Math.min(1, this.progress + deltaSeconds / this.seconds);
    this.pose(THREE.MathUtils.smootherstep(this.progress, 0, 1), feet, facing);
  }

  /**
   * Returns whether the body fits all along the turn started (checked at points
   * spread over the arc), so a turn never swings it through a wall.
   *
   * @param fits Whether the body fits with its feet at a spot.
   * @returns True when every point checked fits.
   */
  pathFits(fits: (feet: THREE.Vector3) => boolean): boolean {
    const [feet, facing] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let sample = 1; sample < PATH_SAMPLES; sample++) {
      this.pose(sample / PATH_SAMPLES, feet, facing);
      if (!fits(feet)) return false;
    }
    return true;
  }

  /**
   * Writes where the body is and faces a share of the way round the turn.
   *
   * @param eased Share of the turn from 0 to 1.
   * @param feet Feet position written.
   * @param facing Level direction the body faces, written.
   */
  private pose(eased: number, feet: THREE.Vector3, facing: THREE.Vector3): void {
    const angle = this.fromAngle + this.turnAngle * eased;
    const radius = THREE.MathUtils.lerp(this.fromRadius, this.toRadius, eased);
    feet.set(this.pivot.x + Math.cos(angle) * radius, 0, this.pivot.z + Math.sin(angle) * radius);
    feet.y = THREE.MathUtils.lerp(this.fromY, this.toY, eased);
    const yaw = this.fromYaw + this.turnYaw * eased;
    facing.set(Math.sin(yaw), 0, Math.cos(yaw));
  }
}

/**
 * Writes where the two walls meet (level), the point a corner turn swings
 * about; for walls that do not cross, the midpoint of the two feet.
 *
 * @param from Turn start.
 * @param to Turn end.
 * @param out Destination.
 * @returns The destination.
 */
function playerStanceCornerPivot(
  from: PlayerStanceCornerEnd,
  to: PlayerStanceCornerEnd,
  out: THREE.Vector3,
): THREE.Vector3 {
  const [a, b] = [from.normal, to.normal];
  const determinant = a.x * b.z - a.z * b.x;
  if (Math.abs(determinant) < 1e-3) return out.addVectors(from.feet, to.feet).multiplyScalar(0.5);
  const da = a.x * from.wall.x + a.z * from.wall.z;
  const db = b.x * to.wall.x + b.z * to.wall.z;
  return out.set((da * b.z - db * a.z) / determinant, 0, (a.x * db - b.x * da) / determinant);
}

/**
 * Returns the signed sweep from one angle about the pivot to another that goes
 * the open way round: through the side both walls face (outside an outside
 * corner, through the open quarter of an inside one), never through the wall.
 *
 * @param from Start angle.
 * @param to End angle.
 * @param fromNormal Outward normal of the start wall.
 * @param toNormal Outward normal of the end wall.
 * @returns Sweep in radians.
 */
function playerStanceCornerSweep(from: number, to: number, fromNormal: THREE.Vector3, toNormal: THREE.Vector3): number {
  const open = Math.atan2(fromNormal.z + toNormal.z, fromNormal.x + toNormal.x);
  const short = playerStanceCornerWrap(to - from);
  const long = short - Math.sign(short) * Math.PI * 2;
  const miss = (sweep: number): number => Math.abs(playerStanceCornerWrap(from + sweep / 2 - open));
  return miss(short) <= miss(long) ? short : long;
}

/**
 * Wraps an angle difference into (-pi, pi], the shorter way round.
 *
 * @param angle Angle in radians.
 * @returns Wrapped angle.
 */
function playerStanceCornerWrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
