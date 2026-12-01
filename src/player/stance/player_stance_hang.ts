import * as THREE from 'three';
import type { ManagerInput } from '@/input/manager_input.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import type { PlayerBodyState } from '@/player/movement/player_body_state.js';
import { playerMovementIsJumpHeld, playerMovementReadAxes } from '@/player/movement/player_movement_input.js';
import { playerGravityFits } from '@/player/gravity/player_gravity_field.js';
import { PLAYER_COLLIDER_RADIUS_METERS } from '@/player/player_constants.js';
import {
  PLAYER_STANCE_HANG_BELOW_TOP_METERS,
  PLAYER_STANCE_HANG_SETTLE_RATE_PER_SECOND,
  PLAYER_STANCE_PULL_UP_LIFT_PART,
  PLAYER_STANCE_PULL_UP_SECONDS,
  PLAYER_STANCE_SHIMMY_SPEED_METERS_PER_SECOND,
  PLAYER_STANCE_WALL_GAP_METERS,
} from './player_stance_constants.js';
import { PlayerStanceCorner } from './player_stance_corner.js';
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
const CORNER_REACH_METERS = PLAYER_COLLIDER_RADIUS_METERS + PLAYER_STANCE_WALL_GAP_METERS + 0.35;
const CORNER_ALONG_METERS = 0.35;
const BEND_MIN_COS = Math.cos(THREE.MathUtils.degToRad(3));
const BEND_TURNS = [90, 60, 120, 30, 150, 15].map((degrees) => THREE.MathUtils.degToRad(degrees));
const REACH_OUT_METERS = 0.8;
const REACH_OUT_MIN_RISE_METERS = 1.2;
const REACH_OUT_MAX_RISE_METERS = 3;
const SETTLE_LEVEL_METERS = 0.05;
const GROUND_LIFT_METERS = 0.05;
const GROUND_REACH_METERS = 0.1;
const DOWN = new THREE.Vector3(0, -1, 0);

/**
 * Ledge hanging: hands on the edge, the body against the wall below. Moving
 * sideways shimmies along the edge, around inside and outside corners where the
 * body fits (as far as the edge goes), moving toward the wall or jumping pulls
 * up onto the top, and moving away or touching the ground lets go.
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
  private readonly travel = new THREE.Vector3();
  private readonly turned = new THREE.Vector3();
  private readonly bend = new THREE.Vector3();
  private readonly scratch = new THREE.Vector3();
  private readonly corner = new PlayerStanceCorner();
  private pullProgress = 0;
  private isArmed = false;

  /**
   * Grabs a ledge in front of the body when one is within a height range and
   * the hanging feet stay clear of the ground.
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
    if (!playerStanceLedgeFind(world, body.getFeetPosition(), facing, minRise, maxRise, this.candidate)) return false;
    if (this.grounded(world, playerStanceLedgeHangFeet(this.candidate, this.target))) return false;
    this.hold(body);
    return true;
  }

  /**
   * Takes the ledge found as the one held and holds the body where it is.
   *
   * @param body Body.
   */
  private hold(body: PlayerBodyState): void {
    this.copyLedge();
    this.corner.stop();
    this.feet.copy(body.getFeetPosition());
    this.isArmed = false;
    body.holdAt(this.feet);
    body.faceToward(this.scratch.copy(this.ledge.normal).negate());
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
    if (!playerStanceLedgeFind(world, body.getFeetPosition(), facing, minRise, maxRise, this.candidate)) return false;
    this.hold(body);
    this.pullStart();
    return true;
  }

  /**
   * Reaches out from a climbed wall for the outer edge of an overhang above and
   * hangs from it (hands only, legs dangling). The body first swings out from
   * under the overhang, then rises into the hang, and only where it fits.
   *
   * @param body Body.
   * @param world Collision world.
   * @param normal Outward normal of the wall climbed.
   * @returns True when the body now hangs from the overhang's edge.
   */
  reachOut(body: PlayerBodyState, world: PlayerCollisionWorld, normal: THREE.Vector3): boolean {
    this.target.copy(body.getFeetPosition()).addScaledVector(normal, REACH_OUT_METERS);
    const facing = this.turned.copy(normal).negate();
    const [low, high] = [REACH_OUT_MIN_RISE_METERS, REACH_OUT_MAX_RISE_METERS];
    if (!playerStanceLedgeFind(world, this.target, facing, low, high, this.candidate)) return false;
    if (!this.roomAt(world, playerStanceLedgeHangFeet(this.candidate, this.target))) return false;
    if (!this.roomAt(world, this.target.setY(body.getFeetPosition().y))) return false;
    this.hold(body);
    return true;
  }

  /**
   * Returns whether a hanging body fits at a spot, clear of the ground.
   *
   * @param world Collision world.
   * @param feet Feet position.
   * @returns True when the body fits there.
   */
  private roomAt(world: PlayerCollisionWorld, feet: THREE.Vector3): boolean {
    return playerGravityFits(world, feet, THREE.Object3D.DEFAULT_UP) && !this.grounded(world, feet);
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
   * @param input Keyboard input (moves are relative to the edge held).
   * @param world Collision world.
   * @param deltaSeconds Step in seconds.
   * @returns Stance after the step.
   */
  step(
    kind: PlayerStanceKind,
    body: PlayerBodyState,
    input: ManagerInput,
    world: PlayerCollisionWorld,
    deltaSeconds: number,
  ): PlayerStanceKind {
    if (kind === 'pull') return this.pullStep(body, deltaSeconds);
    if (this.corner.isTurning()) return this.turnStep(body, deltaSeconds);
    this.readIntent(input);
    const into = -this.intent.dot(this.ledge.normal);
    const jumped = playerMovementIsJumpHeld(input) && !body.getJumpHeld();
    if ((into > INTENT_THRESHOLD && this.isArmed) || jumped) return this.pullStart();
    this.isArmed ||= into <= INTENT_THRESHOLD;
    if (into < -INTENT_THRESHOLD) return 'none';
    this.shimmy(world, this.intent.dot(this.side) * PLAYER_STANCE_SHIMMY_SPEED_METERS_PER_SECOND * deltaSeconds);
    if (this.corner.isTurning()) return this.turnStep(body, deltaSeconds);
    this.settle(body, deltaSeconds);
    return this.grounded(world, this.feet) ? 'none' : 'hang';
  }

  /**
   * Reads the move direction relative to the edge held (forward is into the
   * wall, right is along the edge to the right), so the keys keep their meaning
   * around corners whichever way the camera looks.
   *
   * @param input Keyboard input.
   */
  private readIntent(input: ManagerInput): void {
    const axes = playerMovementReadAxes(input);
    this.side.copy(this.ledge.normal).negate().cross(THREE.Object3D.DEFAULT_UP);
    this.intent.copy(this.ledge.normal).multiplyScalar(-axes.forward).addScaledVector(this.side, axes.right);
  }

  /**
   * Moves the hands along the edge when the edge goes on there and nothing
   * blocks the body; where the edge bends (by any angle), a wall blocks the way
   * or the edge ends, turns the corner instead.
   *
   * @param world Collision world.
   * @param distance Signed distance along the edge (positive to the right).
   */
  private shimmy(world: PlayerCollisionWorld, distance: number): void {
    if (Math.abs(distance) < 1e-6) return;
    const step = Math.abs(distance);
    this.travel.copy(this.side).multiplyScalar(Math.sign(distance));
    this.target.copy(this.feet).setY(this.feet.y + PLAYER_COLLIDER_RADIUS_METERS * 2);
    const reach = step + SHIMMY_CLEARANCE_METERS;
    if (world.castSphere(this.target, this.travel, PLAYER_COLLIDER_RADIUS_METERS * 0.9, reach)) {
      this.turnBend(world, true, step);
      return;
    }
    const facing = this.turned.copy(this.ledge.normal).negate();
    this.target.copy(this.feet).addScaledVector(this.travel, step + SHIMMY_HAND_SPREAD_METERS);
    if (!this.ledgeAt(world, this.target, facing)) return this.turnBend(world, false, step);
    if (this.turnTo(world)) return;
    this.target.copy(this.feet).addScaledVector(this.travel, step);
    if (!this.ledgeAt(world, this.target, facing)) return;
    this.copyLedge();
    this.feet.copy(this.target);
  }

  /**
   * Turns around a corner of any angle: where a wall blocks the way (inside) or
   * the edge ends (outside), looks for the edge of the next face, trying turns
   * of several angles (each probe takes the face's own normal, so any angle
   * near one tried is found).
   *
   * @param world Collision world.
   * @param inside True when a wall blocks the way, false when the edge ends.
   * @param step Distance moved this step.
   */
  private turnBend(world: PlayerCollisionWorld, inside: boolean, step: number): void {
    const normal = this.ledge.normal;
    for (const angle of BEND_TURNS) {
      const [cos, sin] = [Math.cos(angle), inside ? -Math.sin(angle) : Math.sin(angle)];
      this.bend.copy(normal).multiplyScalar(cos).addScaledVector(this.travel, sin);
      if (this.turnCorner(world, this.bendSpot(inside, step, cos, sin), this.turned.copy(this.bend).negate())) return;
    }
  }

  /**
   * Writes where to look for the next face from: the feet for an inside corner;
   * for an outside one, past the corner, out from the guessed face and a short
   * way along it (less than half a meter, so the far face of a thin wall is not
   * taken for it).
   *
   * @param inside True for an inside corner.
   * @param step Distance moved this step.
   * @param cos Cosine of the guessed turn.
   * @param sin Sine of the guessed turn (signed toward the travel).
   * @returns The spot (the reused target).
   */
  private bendSpot(inside: boolean, step: number, cos: number, sin: number): THREE.Vector3 {
    if (inside) return this.target.copy(this.feet);
    this.target.copy(this.ledge.wall).addScaledVector(this.travel, step + SHIMMY_HAND_SPREAD_METERS / 2);
    this.target.addScaledVector(this.bend, CORNER_REACH_METERS).addScaledVector(this.travel, cos * CORNER_ALONG_METERS);
    return this.target.addScaledVector(this.ledge.normal, -sin * CORNER_ALONG_METERS).setY(this.feet.y);
  }

  /**
   * Swings the body on around a corner for a step.
   *
   * @param body Body.
   * @param deltaSeconds Step in seconds.
   * @returns The hang stance.
   */
  private turnStep(body: PlayerBodyState, deltaSeconds: number): PlayerStanceKind {
    this.corner.step(deltaSeconds, this.feet, this.scratch);
    body.holdAt(this.feet);
    body.faceToward(this.scratch);
    return 'hang';
  }

  /**
   * Looks for the edge of the wall around a corner and turns to it.
   *
   * @param world Collision world.
   * @param spot Feet position to look for the edge from.
   * @param facing Direction toward the wall around the corner.
   * @returns True when the turn started.
   */
  private turnCorner(world: PlayerCollisionWorld, spot: THREE.Vector3, facing: THREE.Vector3): boolean {
    return this.ledgeAt(world, spot, facing) && this.turnTo(world);
  }

  /**
   * Takes the edge found as the one held when its wall bends away from the one
   * held and the body fits hanging below it and all along the swing around the
   * bend, and starts swinging the body around to hang in front of it.
   *
   * @param world Collision world.
   * @returns True when the turn started.
   */
  private turnTo(world: PlayerCollisionWorld): boolean {
    if (this.candidate.normal.dot(this.ledge.normal) > BEND_MIN_COS) return false;
    if (!this.roomAt(world, playerStanceLedgeHangFeet(this.candidate, this.target))) return false;
    this.corner.start(
      { feet: this.feet, normal: this.ledge.normal, wall: this.ledge.wall },
      { feet: this.target, normal: this.candidate.normal, wall: this.candidate.wall },
    );
    if (!this.corner.pathFits((feet) => playerGravityFits(world, feet, THREE.Object3D.DEFAULT_UP))) {
      this.corner.stop();
      return false;
    }
    this.copyLedge();
    return true;
  }

  /**
   * Returns whether the ground is right under hanging feet (a slope or floor
   * the body would sink into).
   *
   * @param world Collision world.
   * @param feet Feet position.
   * @returns True when the feet touch the ground there.
   */
  private grounded(world: PlayerCollisionWorld, feet: THREE.Vector3): boolean {
    const radius = PLAYER_COLLIDER_RADIUS_METERS * 0.9;
    this.scratch.copy(feet).setY(feet.y + radius + GROUND_LIFT_METERS);
    return world.castSphere(this.scratch, DOWN, radius, GROUND_REACH_METERS) !== null;
  }

  /**
   * Finds the held ledge again for hanging feet at another spot.
   *
   * @param world Collision world.
   * @param feet Hanging feet position.
   * @param facing Direction toward the wall.
   * @returns True when the edge goes on there (written to the candidate).
   */
  private ledgeAt(world: PlayerCollisionWorld, feet: THREE.Vector3, facing: THREE.Vector3): boolean {
    const rise = PLAYER_STANCE_HANG_BELOW_TOP_METERS;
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
   * Eases the feet into the hanging spot, level first and then up or down (so
   * swinging out from under an overhang never cuts through it), and holds the
   * body there.
   *
   * @param body Body.
   * @param deltaSeconds Step in seconds.
   */
  private settle(body: PlayerBodyState, deltaSeconds: number): void {
    playerStanceLedgeHangFeet(this.ledge, this.target);
    const share = 1 - Math.exp(-PLAYER_STANCE_HANG_SETTLE_RATE_PER_SECOND * deltaSeconds);
    const level = Math.hypot(this.target.x - this.feet.x, this.target.z - this.feet.z) < SETTLE_LEVEL_METERS;
    this.feet.x += (this.target.x - this.feet.x) * share;
    this.feet.z += (this.target.z - this.feet.z) * share;
    if (level) this.feet.y += (this.target.y - this.feet.y) * share;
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
