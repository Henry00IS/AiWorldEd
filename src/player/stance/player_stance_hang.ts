import * as THREE from 'three';
import type { ManagerInput } from '@/input/manager_input.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import type { PlayerLookState } from '@/player/look/player_look_state.js';
import type { PlayerBodyState } from '@/player/movement/player_body_state.js';
import { playerMovementIsJumpHeld, playerMovementReadAxes } from '@/player/movement/player_movement_input.js';
import { PLAYER_COLLIDER_RADIUS_METERS } from '@/player/player_constants.js';
import {
  PLAYER_STANCE_HANG_BELOW_TOP_METERS,
  PLAYER_STANCE_HANG_SETTLE_RATE_PER_SECOND,
  PLAYER_STANCE_PULL_UP_LIFT_PART,
  PLAYER_STANCE_PULL_UP_SECONDS,
  PLAYER_STANCE_SHIMMY_SPEED_METERS_PER_SECOND,
} from './player_stance_constants.js';
import type { PlayerStanceKind } from './player_stance_kind.js';
import {
  createPlayerStanceLedge,
  playerStanceLedgeFind,
  playerStanceLedgeHangFeet,
  playerStanceLedgeStand,
} from './player_stance_ledge.js';

const INTENT_THRESHOLD = 0.5;
const SHIMMY_RISE_SLACK_METERS = 0.2;
const SHIMMY_CLEARANCE_METERS = 0.05;
const SHIMMY_HAND_SPREAD_METERS = 0.3;

/**
 * Ledge hanging: hands on the edge, the body against the wall below. Moving
 * sideways shimmies along the edge (as far as the edge goes), moving toward the
 * wall or jumping pulls up onto the top, and moving away lets go.
 */
export class PlayerStanceHang {
  private readonly ledge = createPlayerStanceLedge();
  private readonly candidate = createPlayerStanceLedge();
  private readonly feet = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly stand = new THREE.Vector3();
  private readonly intent = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly scratch = new THREE.Vector3();
  private pullProgress = 0;
  private isArmed = false;

  /**
   * Grabs a ledge in front of the body when one is within a height range.
   *
   * @param body Body.
   * @param world Collision world.
   * @param facing Direction toward the wall.
   * @param minRise Lowest top above the feet.
   * @param maxRise Highest top above the feet.
   * @returns True when the body now hangs.
   */
  grab(
    body: PlayerBodyState,
    world: PlayerCollisionWorld,
    facing: THREE.Vector3,
    minRise: number,
    maxRise: number,
  ): boolean {
    if (!playerStanceLedgeFind(world, body.getFeetPosition(), facing, minRise, maxRise, this.ledge)) return false;
    this.feet.copy(body.getFeetPosition());
    this.isArmed = false;
    body.holdAt(this.feet);
    body.faceToward(this.scratch.copy(this.ledge.normal).negate());
    return true;
  }

  /**
   * Starts pulling up onto a ledge in front of the body at once (the top of a
   * climbed wall).
   *
   * @param body Body.
   * @param world Collision world.
   * @param facing Direction toward the wall.
   * @param minRise Lowest top above the feet.
   * @param maxRise Highest top above the feet.
   * @returns True when the pull-up started.
   */
  pullOver(
    body: PlayerBodyState,
    world: PlayerCollisionWorld,
    facing: THREE.Vector3,
    minRise: number,
    maxRise: number,
  ): boolean {
    if (!this.grab(body, world, facing, minRise, maxRise)) return false;
    this.pullStart();
    return true;
  }

  /**
   * Returns the ledge held.
   *
   * @returns Outward wall normal at the edge (live reference).
   */
  getNormal(): THREE.Vector3 {
    return this.ledge.normal;
  }

  /**
   * Moves the hanging body for one step.
   *
   * @param kind Current stance ('hang' or 'pull').
   * @param body Body.
   * @param input Keyboard input.
   * @param look Look state (moves are camera-relative).
   * @param world Collision world.
   * @param deltaSeconds Step in seconds.
   * @returns Stance after the step.
   */
  step(
    kind: PlayerStanceKind,
    body: PlayerBodyState,
    input: ManagerInput,
    look: PlayerLookState,
    world: PlayerCollisionWorld,
    deltaSeconds: number,
  ): PlayerStanceKind {
    if (kind === 'pull') return this.pullStep(body, deltaSeconds);
    this.readIntent(body, input, look);
    const into = -this.intent.dot(this.ledge.normal);
    const jumped = playerMovementIsJumpHeld(input) && !body.getJumpHeld();
    if ((into > INTENT_THRESHOLD && this.isArmed) || jumped) return this.pullStart();
    this.isArmed ||= into <= INTENT_THRESHOLD;
    if (into < -INTENT_THRESHOLD) return 'none';
    this.shimmy(world, this.intent.dot(this.side) * PLAYER_STANCE_SHIMMY_SPEED_METERS_PER_SECOND * deltaSeconds);
    this.settle(body, deltaSeconds);
    return 'hang';
  }

  /**
   * Reads the camera-relative move direction and the edge's sideways direction.
   *
   * @param body Body.
   * @param input Keyboard input.
   * @param look Look state.
   */
  private readIntent(body: PlayerBodyState, input: ManagerInput, look: PlayerLookState): void {
    const axes = playerMovementReadAxes(input);
    look.copyHorizontalForwardTo(this.intent, body.getBasis()).multiplyScalar(axes.forward);
    this.intent.addScaledVector(look.copyHorizontalRightTo(this.scratch, body.getBasis()), axes.right);
    this.side.copy(this.ledge.normal).negate().cross(THREE.Object3D.DEFAULT_UP);
  }

  /**
   * Moves the hands along the edge when the edge goes on there and nothing
   * blocks the body.
   *
   * @param world Collision world.
   * @param distance Signed distance along the edge (positive to the right).
   */
  private shimmy(world: PlayerCollisionWorld, distance: number): void {
    if (Math.abs(distance) < 1e-6) return;
    this.scratch.copy(this.side).multiplyScalar(Math.sign(distance));
    this.target.copy(this.feet).setY(this.feet.y + PLAYER_COLLIDER_RADIUS_METERS * 2);
    const reach = Math.abs(distance) + SHIMMY_CLEARANCE_METERS;
    if (world.castSphere(this.target, this.scratch, PLAYER_COLLIDER_RADIUS_METERS * 0.9, reach)) return;
    this.target.copy(this.feet).addScaledVector(this.side, distance + Math.sign(distance) * SHIMMY_HAND_SPREAD_METERS);
    if (!this.ledgeAt(world, this.target)) return;
    this.target.copy(this.feet).addScaledVector(this.side, distance);
    if (!this.ledgeAt(world, this.target)) return;
    this.copyLedge();
    this.feet.copy(this.target);
  }

  /**
   * Finds the held ledge again for hanging feet at another spot.
   *
   * @param world Collision world.
   * @param feet Hanging feet position.
   * @returns True when the edge goes on there (written to the candidate).
   */
  private ledgeAt(world: PlayerCollisionWorld, feet: THREE.Vector3): boolean {
    const rise = PLAYER_STANCE_HANG_BELOW_TOP_METERS;
    const facing = this.scratch.copy(this.ledge.normal).negate();
    const lo = rise - SHIMMY_RISE_SLACK_METERS;
    const hi = rise + SHIMMY_RISE_SLACK_METERS;
    return playerStanceLedgeFind(world, feet, facing, lo, hi, this.candidate);
  }

  /** Takes the ledge found while shimmying as the one held. */
  private copyLedge(): void {
    this.ledge.top.copy(this.candidate.top);
    this.ledge.normal.copy(this.candidate.normal);
    this.ledge.wall.copy(this.candidate.wall);
  }

  /**
   * Eases the feet into the hanging spot and holds the body there.
   *
   * @param body Body.
   * @param deltaSeconds Step in seconds.
   */
  private settle(body: PlayerBodyState, deltaSeconds: number): void {
    playerStanceLedgeHangFeet(this.ledge, this.target);
    this.feet.lerp(this.target, 1 - Math.exp(-PLAYER_STANCE_HANG_SETTLE_RATE_PER_SECOND * deltaSeconds));
    body.holdAt(this.feet);
    body.faceToward(this.scratch.copy(this.ledge.normal).negate());
  }

  /**
   * Starts the pull-up from where the feet are.
   *
   * @returns The pull stance.
   */
  private pullStart(): PlayerStanceKind {
    this.from.copy(this.feet);
    playerStanceLedgeStand(this.ledge, this.stand);
    this.pullProgress = 0;
    return 'pull';
  }

  /**
   * Lifts the body over the edge, then onto the top, and stands it there.
   *
   * @param body Body.
   * @param deltaSeconds Step in seconds.
   * @returns 'pull' while pulling up, 'none' once standing on the top.
   */
  private pullStep(body: PlayerBodyState, deltaSeconds: number): PlayerStanceKind {
    this.pullProgress = Math.min(1, this.pullProgress + deltaSeconds / PLAYER_STANCE_PULL_UP_SECONDS);
    const lift = Math.min(1, this.pullProgress / PLAYER_STANCE_PULL_UP_LIFT_PART);
    const over = Math.max(
      0,
      (this.pullProgress - PLAYER_STANCE_PULL_UP_LIFT_PART) / (1 - PLAYER_STANCE_PULL_UP_LIFT_PART),
    );
    this.feet.lerpVectors(this.from, this.stand, over);
    this.feet.y = THREE.MathUtils.lerp(this.from.y, this.stand.y, THREE.MathUtils.smoothstep(lift, 0, 1));
    if (this.pullProgress < 1) {
      body.holdAt(this.feet);
      return 'pull';
    }
    body.placeFeet(this.feet);
    return 'none';
  }

  /**
   * Returns how far the pull-up has gone.
   *
   * @returns Progress from 0 to 1.
   */
  getPullProgress(): number {
    return this.pullProgress;
  }
}
