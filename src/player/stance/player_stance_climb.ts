import * as THREE from 'three';
import type { ManagerInput } from '@/input/manager_input.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import { PLAYER_COLLIDER_RADIUS_METERS, PLAYER_MIN_WALKABLE_NORMAL_Y } from '@/player/player_constants.js';
import type { PlayerBodyState } from '@/player/movement/player_body_state.js';
import { playerMovementIsJumpHeld, playerMovementReadAxes } from '@/player/movement/player_movement_input.js';
import { playerGravityFits } from '@/player/gravity/player_gravity_field.js';
import { playerGravityTurnToward } from '@/player/gravity/player_gravity_turn.js';
import {
  PLAYER_STANCE_CLIMB_JUMP_OUT_METERS_PER_SECOND,
  PLAYER_STANCE_CLIMB_JUMP_UP_METERS_PER_SECOND,
  PLAYER_STANCE_CLIMB_MIN_NORMAL_UP,
  PLAYER_STANCE_CLIMB_MIN_STEEPNESS_DEGREES,
  PLAYER_STANCE_CLIMB_SIDE_SPEED_METERS_PER_SECOND,
  PLAYER_STANCE_CLIMB_SPEED_METERS_PER_SECOND,
  PLAYER_STANCE_HANG_BELOW_TOP_METERS,
  PLAYER_STANCE_WALL_GAP_METERS,
} from './player_stance_constants.js';
import type { PlayerStanceHang } from './player_stance_hang.js';
import type { PlayerStanceKind } from './player_stance_kind.js';

const CLIMB_MAX_NORMAL_UP = Math.cos(THREE.MathUtils.degToRad(PLAYER_STANCE_CLIMB_MIN_STEEPNESS_DEGREES));
const CHEST_HEIGHT_METERS = 0.875;
const KNEE_HEIGHT_METERS = 0.3;
const WALL_REACH_METERS = PLAYER_COLLIDER_RADIUS_METERS + 0.4;
const FLOOR_REACH_METERS = 0.12;
const TOP_MIN_RISE_METERS = 0.5;
const START_MIN_INTENT = 0.5;
const START_LOOK_UP_METERS = 0.3;
const DOWN = new THREE.Vector3(0, -1, 0);

/**
 * Climbing with the wall climbing kit: on a wall at least 70 degrees steep the
 * body clings facing the wall, leaning with it (so the camera tilts a little on
 * walls that are not upright). Forward and back climb up and down the wall,
 * left and right go sideways, jump pushes off, and climbing down onto a floor
 * stands there. Climbing up stops at the top as high as a ledge is hung from
 * (hands on the edge, arms straight) and pulls up onto it from there. The body
 * only moves where its whole capsule fits, head included, so a wall that steps
 * out below (a wall on a wider bar) or above (an overhang) stops the climb
 * instead of sinking the body into it; under an overhang with an edge the body
 * reaches out and hangs from that edge instead.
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
  private readonly heading = new THREE.Vector3();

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
   * Starts climbing the wall the body touches while moving into it, where the
   * body fits on the wall (and a little higher up).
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
    if (!this.wallAt(world, this.feet) || !playerGravityFits(world, this.feet, this.along)) return false;
    if (!this.roomAbove(world)) return false;
    this.lean(body, world);
    return true;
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
   * @param hang Ledge hanging, which pulls up at the top of the wall.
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
    const top = PLAYER_STANCE_HANG_BELOW_TOP_METERS;
    if (
      axes.forward > 0 &&
      hang.pullOver(body, world, this.inward.copy(this.normal).negate(), TOP_MIN_RISE_METERS, top)
    )
      return 'pull';
    if (axes.forward < 0 && this.onFloor(world)) return this.standDown(body);
    if (!this.slide(world)) return this.cramped(body, world, hang, axes.forward);
    this.lean(body, world);
    return 'climb';
  }

  /**
   * Handles a climb step the body does not fit into: climbing up under an
   * overhang reaches out for its outer edge and hangs from it (hands only, so
   * it can be climbed over), climbing down lets go, and otherwise the body
   * stays where it is.
   *
   * @param body Body.
   * @param world Collision world.
   * @param hang Ledge hanging.
   * @param forward Up (positive) or down (negative) input along the wall.
   * @returns Stance after the step.
   */
  private cramped(
    body: PlayerBodyState,
    world: PlayerCollisionWorld,
    hang: PlayerStanceHang,
    forward: number,
  ): PlayerStanceKind {
    if (forward < 0) return 'none';
    if (forward > 0 && hang.reachOut(body, world, this.normal)) return 'hang';
    this.lean(body, world);
    return 'climb';
  }

  /**
   * Moves along the wall when nothing blocks the way, the wall goes on and the
   * whole capsule fits where it gets to.
   *
   * @param world Collision world.
   * @returns False when the wall goes on there but the body does not fit (it
   *   lets go climbing up or down).
   */
  private slide(world: PlayerCollisionWorld): boolean {
    const distance = this.move.length();
    if (distance < 1e-6) return true;
    this.probe.copy(this.feet).addScaledVector(this.along, CHEST_HEIGHT_METERS);
    const direction = this.inward.copy(this.move).divideScalar(distance);
    if (world.castSphere(this.probe, direction, PLAYER_COLLIDER_RADIUS_METERS * 0.9, distance + 0.02)) return true;
    this.candidate.copy(this.feet).add(this.move);
    if (!this.wallAt(world, this.candidate)) return true;
    if (!playerGravityFits(world, this.candidate, this.along)) return false;
    this.feet.copy(this.candidate);
    return true;
  }

  /**
   * Returns whether the body fits on the wall a little above the feet (or the
   * wall ends there), so a climb is not started where it stops at once.
   *
   * @param world Collision world.
   * @returns True when the climb can get going.
   */
  private roomAbove(world: PlayerCollisionWorld): boolean {
    this.candidate.copy(this.feet).addScaledVector(this.along, START_LOOK_UP_METERS);
    return !this.wallAt(world, this.candidate) || playerGravityFits(world, this.candidate, this.along);
  }

  /**
   * Holds the body at the feet, leaning with the wall and facing it.
   *
   * @param body Body.
   * @param world Collision world (its capsule leans along).
   */
  private lean(body: PlayerBodyState, world: PlayerCollisionWorld): void {
    body.turnUp(
      playerGravityTurnToward(body.getUp(), this.along, Math.PI, this.turn, body.copyFacingTo(this.heading)),
      false,
    );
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
    body.turnUp(
      playerGravityTurnToward(
        body.getUp(),
        THREE.Object3D.DEFAULT_UP,
        Math.PI,
        this.turn,
        body.copyFacingTo(this.heading),
      ),
      false,
    );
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
