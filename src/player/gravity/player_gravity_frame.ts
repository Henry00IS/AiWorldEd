import * as THREE from 'three';
import { PLAYER_GRAVITY_UPRIGHT_RADIANS, PLAYER_GRAVITY_VIEW_RATE_PER_SECOND } from './player_gravity_constants.js';
import { playerGravityTurnToward } from './player_gravity_turn.js';

/**
 * The player's frame of reference: a rotation from the world (Y up) onto the
 * surface the player stands on. The camera's look angles and the body's facing
 * are measured in it, so turning the frame (walking onto a wall) carries the
 * view along without any jump. It eases onto the body's up, so the camera turns
 * smoothly even when the body steps onto a wall at once. Back upright it is the
 * identity again: the turn it gathered around the world up is handed back to
 * whoever measures angles in it.
 */
export class PlayerGravityFrame {
  readonly quaternion = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly scratchTurn = new THREE.Quaternion();
  private readonly scratchSide = new THREE.Vector3();

  /** Stands the frame upright in the world again. */
  reset(): void {
    this.quaternion.identity();
    this.up.set(0, 1, 0);
  }

  /**
   * Returns the frame's up direction.
   *
   * @returns Unit up (live reference, do not change).
   */
  getUp(): THREE.Vector3 {
    return this.up;
  }

  /**
   * Returns whether the frame stands upright in the world.
   *
   * @returns True when upright.
   */
  isUpright(): boolean {
    return this.up.y >= Math.cos(PLAYER_GRAVITY_UPRIGHT_RADIANS);
  }

  /**
   * Turns the frame part of the way onto an up direction, the shortest way (an
   * opposite up turns around the frame's sideways axis, like a head over heels
   * flip).
   *
   * @param bodyUp Unit up of the body.
   * @param deltaSeconds Frame time.
   * @param ratePerSecond Easing rate (1 / time constant).
   * @returns Yaw handed back when the frame came upright (else 0), in radians.
   */
  easeToward(bodyUp: THREE.Vector3, deltaSeconds: number, ratePerSecond = PLAYER_GRAVITY_VIEW_RATE_PER_SECOND): number {
    if (this.quaternion.w === 1 && bodyUp.y >= Math.cos(PLAYER_GRAVITY_UPRIGHT_RADIANS)) return 0;
    const angle = this.up.angleTo(bodyUp);
    const blend = 1 - Math.exp(-ratePerSecond * Math.max(0, deltaSeconds));
    const step = angle < PLAYER_GRAVITY_UPRIGHT_RADIANS ? angle : angle * blend;
    this.quaternion
      .premultiply(playerGravityTurnToward(this.up, bodyUp, step, this.scratchTurn, this.sideAxis()))
      .normalize();
    this.up.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();
    return this.isUpright() ? this.snapUpright() : 0;
  }

  /**
   * Writes the frame carried onto another up the shortest way (the basis the
   * body moves in while the frame still eases toward it).
   *
   * @param bodyUp Unit up of the body.
   * @param target Destination rotation.
   * @returns The target rotation.
   */
  copyBasisFor(bodyUp: THREE.Vector3, target: THREE.Quaternion): THREE.Quaternion {
    playerGravityTurnToward(this.up, bodyUp, Math.PI, this.scratchTurn, this.sideAxis());
    return target.copy(this.quaternion).premultiply(this.scratchTurn);
  }

  /**
   * Returns the frame's sideways axis in the world.
   *
   * @returns Unit axis (scratch vector).
   */
  private sideAxis(): THREE.Vector3 {
    return this.scratchSide.set(1, 0, 0).applyQuaternion(this.quaternion);
  }

  /**
   * Returns the turn of an upright frame around the world up.
   *
   * @returns Yaw in radians.
   */
  private yawOnly(): number {
    return 2 * Math.atan2(this.quaternion.y, this.quaternion.w);
  }

  /**
   * Stands the frame exactly upright as the identity.
   *
   * @returns The turn around the world up it had, in radians.
   */
  private snapUpright(): number {
    const yaw = this.yawOnly();
    this.reset();
    return yaw;
  }
}
