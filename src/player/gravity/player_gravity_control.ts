import * as THREE from 'three';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import type { PlayerLookState } from '@/player/look/player_look_state.js';
import type { PlayerBodyGravity } from '@/player/movement/player_body_hooks.js';
import type { PlayerBodyState } from '@/player/movement/player_body_state.js';
import {
  PLAYER_COLLIDER_HEIGHT_METERS,
  PLAYER_COLLIDER_RADIUS_METERS,
  PLAYER_GRAVITY_METERS_PER_SECOND_SQUARED,
  PLAYER_MAX_WALKABLE_SLOPE_DEGREES,
} from '@/player/player_constants.js';
import {
  PLAYER_GRAVITY_AIR_TURN_RADIANS_PER_SECOND,
  PLAYER_GRAVITY_FIELD_PULL_METERS_PER_SECOND_SQUARED,
  PLAYER_GRAVITY_GROUND_TURN_RADIANS_PER_SECOND,
  PLAYER_GRAVITY_UPRIGHT_RADIANS,
  PLAYER_GRAVITY_WALL_STEP_MAX_DEGREES,
  PLAYER_GRAVITY_WRAP_REACH_METERS,
} from './player_gravity_constants.js';
import { PlayerGravityField, playerGravityFits } from './player_gravity_field.js';
import { createPlayerGravityHeading } from './player_gravity_heading.js';
import { PLAYER_GRAVITY_GEAR_DEFAULT, type PlayerGravityGear } from './player_gravity_gear.js';
import { playerGravityLandingSeconds, playerGravityRightingRate } from './player_gravity_landing.js';
import { playerGravityTurnToward } from './player_gravity_turn.js';

const WALL_STEP_MAX_RADIANS = THREE.MathUtils.degToRad(PLAYER_GRAVITY_WALL_STEP_MAX_DEGREES);
const WALL_STEP_MIN_RADIANS = THREE.MathUtils.degToRad(PLAYER_MAX_WALKABLE_SLOPE_DEGREES);
const GROUND_PROBE_LIFT_METERS = 0.2;
const GROUND_PROBE_REACH_METERS = 0.6;
const WALL_STEP_HEIGHT_METERS = PLAYER_COLLIDER_RADIUS_METERS + 0.05;
const WALL_STEP_REACH_METERS = PLAYER_COLLIDER_RADIUS_METERS + 0.3;
const WRAP_JUMP_SPEED_METERS_PER_SECOND = 0.5;
const WALL_STEP_MIN_INTENT = 0.5;

/**
 * Gravity of the worn gear. With the gravity boots the surface under the feet
 * is down: walking follows slopes, walking into a wall steps onto it, walking
 * over an outer edge wraps around it, and in the air the nearest surface pulls
 * (so a jump can fall onto a wall, or around a block like a small moon).
 * Without the boots, or while the grapple beam pulls, world gravity pulls, and
 * a tilted body turns upright while it falls, quickly enough to be upright
 * before it lands. Surfaces the player would not fit on attract nothing.
 */
export class PlayerGravityControl implements PlayerBodyGravity {
  private gear: PlayerGravityGear = PLAYER_GRAVITY_GEAR_DEFAULT;
  private readonly field = new PlayerGravityField();
  private readonly heading = createPlayerGravityHeading();
  private wasGrounded = false;
  private readonly turn = new THREE.Quaternion();
  private readonly probe = new THREE.Vector3();
  private readonly down = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();

  /**
   * Returns the gear worn.
   *
   * @returns Gear.
   */
  getGear(): PlayerGravityGear {
    return this.gear;
  }

  /**
   * Puts on other gear.
   *
   * @param gear Gear to wear.
   */
  setGear(gear: PlayerGravityGear): void {
    this.gear = gear;
    this.field.forget();
  }

  /**
   * Writes the pull and turns the body's up before the body moves.
   *
   * @param body Body.
   * @param world Collision world.
   * @param look Look state (where the player looks).
   * @param deltaSeconds Step in seconds.
   */
  prepare(body: PlayerBodyState, world: PlayerCollisionWorld, look: PlayerLookState, deltaSeconds: number): void {
    this.wasGrounded = body.getIsGrounded();
    if (body.getIsPulled()) this.field.forget();
    if (body.getIsHolding()) return;
    if (this.booted(body) && this.bootsPrepare(body, world, look, deltaSeconds)) return;
    this.fallPrepare(body, world, deltaSeconds);
  }

  /**
   * Carries a booted body onto the wall it walked into, or around the edge it
   * walked over.
   *
   * @param body Body.
   * @param world Collision world.
   */
  settle(body: PlayerBodyState, world: PlayerCollisionWorld): void {
    if (!this.booted(body) || body.getIsHolding()) return;
    if (this.stepOntoWall(body, world)) return;
    this.wrapEdge(body, world);
  }

  /**
   * Returns whether the boots hold the body: worn, and no grapple beam pulling
   * it.
   *
   * @param body Body.
   * @returns True when the boots' gravity applies.
   */
  private booted(body: PlayerBodyState): boolean {
    return this.gear === 'boots' && !body.getIsPulled();
  }

  /**
   * Boots pull: the ground's slope while standing, the likeliest wanted surface
   * while airborne.
   *
   * @param body Body.
   * @param world Collision world.
   * @param look Look state.
   * @param deltaSeconds Step in seconds.
   * @returns False when no surface is near (world gravity takes over).
   */
  private bootsPrepare(
    body: PlayerBodyState,
    world: PlayerCollisionWorld,
    look: PlayerLookState,
    deltaSeconds: number,
  ): boolean {
    if (!body.getIsGrounded()) return this.airPrepare(body, world, look, deltaSeconds);
    const up = body.getUp();
    const ground = this.groundNormal(body, world);
    if (ground)
      body.turnUp(
        playerGravityTurnToward(up, ground, PLAYER_GRAVITY_GROUND_TURN_RADIANS_PER_SECOND * deltaSeconds, this.turn),
        true,
      );
    body.getAcceleration().copy(body.getUp()).multiplyScalar(-PLAYER_GRAVITY_FIELD_PULL_METERS_PER_SECOND_SQUARED);
    return true;
  }

  /**
   * Boots pull in the air: toward the surface the player most likely wants,
   * judged by distance, flight and look.
   *
   * @param body Body.
   * @param world Collision world.
   * @param look Look state.
   * @param deltaSeconds Step in seconds.
   * @returns False when no surface is near (world gravity takes over).
   */
  private airPrepare(
    body: PlayerBodyState,
    world: PlayerCollisionWorld,
    look: PlayerLookState,
    deltaSeconds: number,
  ): boolean {
    const up = body.getUp();
    body.copyVelocityTo(this.heading.velocity);
    look.copyLookForwardTo(this.heading.look);
    const sample = this.field.sample(world, body.getFeetPosition(), up, this.heading);
    if (!sample) return false;
    body.getAcceleration().copy(sample.up).multiplyScalar(-PLAYER_GRAVITY_FIELD_PULL_METERS_PER_SECOND_SQUARED);
    const turn = PLAYER_GRAVITY_AIR_TURN_RADIANS_PER_SECOND * deltaSeconds;
    body.turnUp(playerGravityTurnToward(up, sample.up, turn, this.turn), false, true);
    return true;
  }

  /**
   * Returns the normal of the ground right under the feet.
   *
   * @param body Body.
   * @param world Collision world.
   * @returns Unit normal (reused vector), or null when the feet are over an
   *   edge.
   */
  private groundNormal(body: PlayerBodyState, world: PlayerCollisionWorld): THREE.Vector3 | null {
    const up = body.getUp();
    this.probe.copy(body.getFeetPosition()).addScaledVector(up, GROUND_PROBE_LIFT_METERS);
    const hit = world.raycastNearest(this.probe, this.down.copy(up).negate(), GROUND_PROBE_REACH_METERS);
    return hit ? this.normal.copy(hit.normal) : null;
  }

  /**
   * World gravity: pulls down and turns a tilted body upright (about its
   * middle) before it lands, timed by where the feet will be once upright.
   *
   * @param body Body.
   * @param world Collision world.
   * @param deltaSeconds Step in seconds.
   */
  private fallPrepare(body: PlayerBodyState, world: PlayerCollisionWorld, deltaSeconds: number): void {
    const acceleration = body.getAcceleration().set(0, -PLAYER_GRAVITY_METERS_PER_SECOND_SQUARED, 0);
    const up = body.getUp();
    const remaining = up.angleTo(THREE.Object3D.DEFAULT_UP);
    if (remaining < PLAYER_GRAVITY_UPRIGHT_RADIANS) return;
    if (body.getIsGrounded()) body.detach();
    const feet = this.probe
      .copy(up)
      .sub(THREE.Object3D.DEFAULT_UP)
      .multiplyScalar(PLAYER_COLLIDER_HEIGHT_METERS / 2);
    feet.add(body.getFeetPosition());
    const landing = playerGravityLandingSeconds(world, feet, body.copyVelocityTo(this.velocity), acceleration);
    const rate = playerGravityRightingRate(remaining, landing);
    this.side.set(1, 0, 0).applyQuaternion(body.getBasis());
    body.turnUp(
      playerGravityTurnToward(up, THREE.Object3D.DEFAULT_UP, rate * deltaSeconds, this.turn, this.side),
      false,
      true,
    );
  }

  /**
   * Stands the body on the steep surface it flew into, or walks into while
   * standing (any height, a low block too).
   *
   * @param body Body.
   * @param world Collision world.
   * @returns True when the body stepped onto it.
   */
  private stepOntoWall(body: PlayerBodyState, world: PlayerCollisionWorld): boolean {
    const direction = this.stepDirection(body);
    if (!direction) return false;
    const up = body.getUp();
    this.probe.copy(body.getFeetPosition()).addScaledVector(up, WALL_STEP_HEIGHT_METERS);
    const hit = world.raycastNearest(this.probe, direction, WALL_STEP_REACH_METERS);
    const tilt = hit ? hit.normal.angleTo(up) : 0;
    if (!hit || tilt <= WALL_STEP_MIN_RADIANS || tilt > WALL_STEP_MAX_RADIANS) return false;
    if (!playerGravityFits(world, hit.point, hit.normal)) return false;
    body.turnUp(playerGravityTurnToward(up, hit.normal, Math.PI, this.turn), true);
    body.placeFeet(this.probe.copy(hit.point).addScaledVector(hit.normal, PLAYER_COLLIDER_RADIUS_METERS * 0.05));
    this.field.forget();
    return true;
  }

  /**
   * Returns where to look for a surface to step onto: into the wall touched in
   * flight, or where the body walks while standing.
   *
   * @param body Body.
   * @returns Unit direction, or null when there is none.
   */
  private stepDirection(body: PlayerBodyState): THREE.Vector3 | null {
    const wall = body.copyWallNormalTo(this.normal);
    if (!body.getIsGrounded()) return wall.lengthSq() > 1e-6 ? this.down.copy(wall).negate() : null;
    const intent = body.copyMoveIntentTo(this.down);
    return intent.lengthSq() > WALL_STEP_MIN_INTENT ** 2 ? intent.normalize() : null;
  }

  /**
   * Wraps a body that walked over an outer edge around it onto the next face.
   *
   * @param body Body.
   * @param world Collision world.
   */
  private wrapEdge(body: PlayerBodyState, world: PlayerCollisionWorld): void {
    if (!this.wasGrounded || body.getIsGrounded()) return;
    if (body.getVerticalVelocity() > WRAP_JUMP_SPEED_METERS_PER_SECOND) return;
    const up = body.getUp();
    const sample = this.field.sample(world, body.getFeetPosition(), up);
    if (!sample || sample.distance > PLAYER_GRAVITY_WRAP_REACH_METERS) return;
    body.turnUp(playerGravityTurnToward(up, sample.up, Math.PI, this.turn), true);
    body.placeFeet(this.probe.copy(sample.point));
  }
}
