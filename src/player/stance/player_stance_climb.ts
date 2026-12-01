import * as THREE from 'three';
import type { ManagerInput } from '@/input/manager_input.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import { PLAYER_COLLIDER_RADIUS_METERS, PLAYER_MIN_WALKABLE_NORMAL_Y } from '@/player/player_constants.js';
import type { PlayerBodyState } from '@/player/movement/player_body_state.js';
import { playerMovementIsJumpHeld, playerMovementReadAxes } from '@/player/movement/player_movement_input.js';
import { playerGravityTurnToward } from '@/player/gravity/player_gravity_turn.js';
import {
  PLAYER_STANCE_CLIMB_JUMP_OUT_METERS_PER_SECOND,
  PLAYER_STANCE_CLIMB_JUMP_UP_METERS_PER_SECOND,
  PLAYER_STANCE_CLIMB_MIN_NORMAL_UP,
  PLAYER_STANCE_CLIMB_MIN_STEEPNESS_DEGREES,
  PLAYER_STANCE_CLIMB_SIDE_SPEED_METERS_PER_SECOND,
  PLAYER_STANCE_CLIMB_SPEED_METERS_PER_SECOND,
  PLAYER_STANCE_WALL_GAP_METERS,
} from './player_stance_constants.js';
import type { PlayerStanceHang } from './player_stance_hang.js';
import type { PlayerStanceKind } from './player_stance_kind.js';

const CLIMB_MAX_NORMAL_UP = Math.cos(THREE.MathUtils.degToRad(PLAYER_STANCE_CLIMB_MIN_STEEPNESS_DEGREES));
const CHEST_HEIGHT_METERS = 0.875;
const KNEE_HEIGHT_METERS = 0.3;
const HEAD_HEIGHT_METERS = 1.55;
const WALL_REACH_METERS = PLAYER_COLLIDER_RADIUS_METERS + 0.4;
const FLOOR_REACH_METERS = 0.12;
const TOP_MIN_RISE_METERS = 0.5;
const TOP_MAX_RISE_METERS = 1.9;
const START_MIN_INTENT = 0.5;
const DOWN = new THREE.Vector3(0, -1, 0);

/**
 * Climbing with the wall climbing kit: on a wall at least 70 degrees steep the
 * body clings facing the wall, leaning with it (so the camera tilts a little on
 * walls that are not upright). Forward and back climb up and down the wall,
 * left and right go sideways, jump pushes off, climbing over the top pulls up
 * onto it and climbing down onto a floor stands there.
 */
export class PlayerStanceClimb {
  private readonly normal = new THREE.Vector3();
  private readonly along = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly feet = new THREE.Vector3();
  private readonly probe = new THREE.Vector3();
  private readonly candidate = new THREE.Vector3();
  private readonly inward = new THREE.Vector3();
  private readonly move = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  /**
   * Returns whether a surface normal belongs to a climbable wall.
   *
   * @param normal Unit surface normal.
   * @returns True for steep walls and moderate overhangs.
   */
  static isClimbable(normal: THREE.Vector3): boolean {
    return normal.y <= CLIMB_MAX_NORMAL_UP && normal.y >= PLAYER_STANCE_CLIMB_MIN_NORMAL_UP;
  }

  /**
   * Starts climbing the wall the body touches while moving into it.
   *
   * @param body Body.
   * @param world Collision world.
   * @returns True when the body now clings to the wall.
   */
  start(body: PlayerBodyState, world: PlayerCollisionWorld): boolean {
    const wall = body.copyWallNormalTo(this.normal);
    if (wall.lengthSq() < 1e-6 || -body.copyMoveIntentTo(this.move).dot(wall) < START_MIN_INTENT) return false;
    if (!PlayerStanceClimb.isClimbable(wall)) return false;
    this.alignTo(wall);
    this.feet.copy(body.getFeetPosition());
    return this.cling(body, world, this.feet);
  }

  /**
   * Returns the outward normal of the wall climbed.
   *
   * @returns Unit normal (live reference).
   */
  getNormal(): THREE.Vector3 {
    return this.normal;
  }

  /**
   * Moves the climbing body for one step.
   *
   * @param body Body.
   * @param input Keyboard input.
   * @param world Collision world.
   * @param hang Ledge hanging, which takes over at the top of the wall.
   * @param deltaSeconds Step in seconds.
   * @returns Stance after the step.
   */
  step(
    body: PlayerBodyState,
    input: ManagerInput,
    world: PlayerCollisionWorld,
    hang: PlayerStanceHang,
    deltaSeconds: number,
  ): PlayerStanceKind {
    if (playerMovementIsJumpHeld(input) && !body.getJumpHeld()) return this.jumpOff(body);
    const axes = playerMovementReadAxes(input);
    this.move.copy(this.along).multiplyScalar(axes.forward * PLAYER_STANCE_CLIMB_SPEED_METERS_PER_SECOND);
    this.move.addScaledVector(this.side, axes.right * PLAYER_STANCE_CLIMB_SIDE_SPEED_METERS_PER_SECOND);
    this.move.multiplyScalar(deltaSeconds);
    if (
      axes.forward > 0 &&
      this.atTop(world) &&
      hang.pullOver(body, world, this.inward, TOP_MIN_RISE_METERS, TOP_MAX_RISE_METERS)
    )
      return 'pull';
    if (axes.forward < 0 && this.onFloor(world)) return this.standDown(body);
    this.slide(world);
    this.lean(body, world);
    return 'climb';
  }

  /**
   * Moves along the wall when nothing blocks the way and the wall goes on.
   *
   * @param world Collision world.
   */
  private slide(world: PlayerCollisionWorld): void {
    const distance = this.move.length();
    if (distance < 1e-6) return;
    this.probe.copy(this.feet).addScaledVector(this.along, CHEST_HEIGHT_METERS);
    const direction = this.inward.copy(this.move).divideScalar(distance);
    if (world.castSphere(this.probe, direction, PLAYER_COLLIDER_RADIUS_METERS * 0.9, distance + 0.02)) return;
    this.candidate.copy(this.feet).add(this.move);
    if (!this.wallAt(world, this.candidate)) return;
    this.feet.copy(this.candidate);
  }

  /**
   * Clings to the wall at a feet position: finds the wall in front of the
   * chest, leans the body with it and keeps the gap.
   *
   * @param body Body.
   * @param world Collision world.
   * @param feet Feet position to cling at.
   * @returns False when no climbable wall is there.
   */
  private cling(body: PlayerBodyState, world: PlayerCollisionWorld, feet: THREE.Vector3): boolean {
    if (!this.wallAt(world, feet)) return false;
    this.feet.copy(feet);
    this.lean(body, world);
    return true;
  }

  /**
   * Holds the body at the feet, leaning with the wall and facing it.
   *
   * @param body Body.
   * @param world Collision world (its capsule leans along).
   */
  private lean(body: PlayerBodyState, world: PlayerCollisionWorld): void {
    body.turnUp(playerGravityTurnToward(body.getUp(), this.along, Math.PI, this.turn), false);
    world.getCharacterRig()?.orient(body.getUp());
    body.holdAt(this.feet);
    body.faceToward(this.inward.copy(this.normal).negate());
  }

  /**
   * Finds the climbable wall in front of the chest for feet at a spot and moves
   * the spot to keep the gap to it. The wall must reach down to the knees too:
   * a thin lip (a bridge's edge) is grabbed as a ledge instead of climbed.
   *
   * @param world Collision world.
   * @param feet Feet position (moved onto the wall's gap).
   * @returns False when no climbable wall is in reach.
   */
  private wallAt(world: PlayerCollisionWorld, feet: THREE.Vector3): boolean {
    const chest = this.probe.copy(feet).addScaledVector(this.along, CHEST_HEIGHT_METERS);
    const hit = world.raycastNearest(chest, this.inward.copy(this.normal).negate(), WALL_REACH_METERS);
    if (!hit || !PlayerStanceClimb.isClimbable(hit.normal)) return false;
    this.alignTo(hit.normal);
    feet.copy(hit.point).addScaledVector(this.normal, PLAYER_COLLIDER_RADIUS_METERS + PLAYER_STANCE_WALL_GAP_METERS);
    feet.addScaledVector(this.along, -CHEST_HEIGHT_METERS);
    const knee = this.probe.copy(feet).addScaledVector(this.along, KNEE_HEIGHT_METERS);
    return world.raycastNearest(knee, this.inward.copy(this.normal).negate(), WALL_REACH_METERS) !== null;
  }

  /**
   * Takes a wall normal and the directions up along it and sideways.
   *
   * @param normal Unit outward wall normal.
   */
  private alignTo(normal: THREE.Vector3): void {
    this.normal.copy(normal);
    this.along.copy(THREE.Object3D.DEFAULT_UP).addScaledVector(this.normal, -this.normal.y).normalize();
    this.side.copy(this.normal).negate().cross(this.along);
  }

  /**
   * Returns whether the wall ends below the head (the top is near).
   *
   * @param world Collision world.
   * @returns True when nothing is in front of the head.
   */
  private atTop(world: PlayerCollisionWorld): boolean {
    this.probe.copy(this.feet).addScaledVector(this.along, HEAD_HEIGHT_METERS);
    return !world.raycastNearest(this.probe, this.inward.copy(this.normal).negate(), WALL_REACH_METERS);
  }

  /**
   * Returns whether walkable floor is right under the feet.
   *
   * @param world Collision world.
   * @returns True when climbing down reached the floor.
   */
  private onFloor(world: PlayerCollisionWorld): boolean {
    this.probe.copy(this.feet).setY(this.feet.y + FLOOR_REACH_METERS);
    const hit = world.raycastNearest(this.probe, DOWN, FLOOR_REACH_METERS * 2);
    return hit !== null && hit.normal.y >= PLAYER_MIN_WALKABLE_NORMAL_Y;
  }

  /**
   * Stands upright on the floor below the wall.
   *
   * @param body Body.
   * @returns The free stance.
   */
  private standDown(body: PlayerBodyState): PlayerStanceKind {
    body.turnUp(playerGravityTurnToward(body.getUp(), THREE.Object3D.DEFAULT_UP, Math.PI, this.turn), false);
    body.placeFeet(this.feet);
    return 'none';
  }

  /**
   * Pushes off the wall.
   *
   * @param body Body.
   * @returns The free stance.
   */
  private jumpOff(body: PlayerBodyState): PlayerStanceKind {
    this.move
      .set(this.normal.x, 0, this.normal.z)
      .normalize()
      .multiplyScalar(PLAYER_STANCE_CLIMB_JUMP_OUT_METERS_PER_SECOND);
    this.move.y = PLAYER_STANCE_CLIMB_JUMP_UP_METERS_PER_SECOND;
    body.holdAt(this.feet);
    body.setVelocity(this.move);
    body.detach();
    return 'none';
  }
}
