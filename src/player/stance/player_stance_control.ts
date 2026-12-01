import * as THREE from 'three';
import type { ManagerInput } from '@/input/manager_input.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import type { PlayerLookState } from '@/player/look/player_look_state.js';
import type { PlayerBodyStance } from '@/player/movement/player_body_hooks.js';
import type { PlayerBodyState } from '@/player/movement/player_body_state.js';
import {
  PLAYER_STANCE_GRAB_MAX_RISE_METERS,
  PLAYER_STANCE_GRAB_MAX_RISE_SPEED_METERS_PER_SECOND,
  PLAYER_STANCE_GRAB_MAX_TILT_RADIANS,
  PLAYER_STANCE_GRAB_MIN_RISE_METERS,
  PLAYER_STANCE_MANTLE_MIN_RISE_METERS,
  PLAYER_STANCE_REGRAB_SECONDS,
} from './player_stance_constants.js';
import { PlayerStanceClimb } from './player_stance_climb.js';
import { PlayerStanceHang } from './player_stance_hang.js';
import type { PlayerStanceKind } from './player_stance_kind.js';

const GRAB_MIN_INTENT = 0.3;

/**
 * Holding on for the player: grabbing ledges while airborne (always), and
 * climbing steep walls while the wall climbing kit is worn.
 */
export class PlayerStanceControl implements PlayerBodyStance {
  private kind: PlayerStanceKind = 'none';
  private regrabRemaining = 0;
  private canClimb = false;
  private readonly hang = new PlayerStanceHang();
  private readonly climb = new PlayerStanceClimb();
  private readonly toward = new THREE.Vector3();
  private readonly intent = new THREE.Vector3();

  /**
   * Returns how the player holds on now.
   *
   * @returns Stance.
   */
  getKind(): PlayerStanceKind {
    return this.kind;
  }

  /**
   * Allows or ends wall climbing (the climbing kit is worn or taken off).
   *
   * @param canClimb Whether walls can be climbed.
   */
  setCanClimb(canClimb: boolean): void {
    this.canClimb = canClimb;
    if (!canClimb && this.kind === 'climb') this.letGo();
  }

  /** Lets go of whatever is held (respawn, gear change). */
  letGo(): void {
    this.kind = 'none';
    this.regrabRemaining = PLAYER_STANCE_REGRAB_SECONDS;
  }

  /**
   * Moves the body for one step while holding on.
   *
   * @param body Body.
   * @param input Keyboard input.
   * @param look Look state.
   * @param world Collision world.
   * @param deltaSeconds Step in seconds.
   * @returns True while it holds the body.
   */
  hold(
    body: PlayerBodyState,
    input: ManagerInput,
    look: PlayerLookState,
    world: PlayerCollisionWorld,
    deltaSeconds: number,
  ): boolean {
    this.regrabRemaining = Math.max(0, this.regrabRemaining - deltaSeconds);
    if (this.kind === 'none') return false;
    const next =
      this.kind === 'climb'
        ? this.climb.step(body, input, world, this.hang, deltaSeconds)
        : this.hang.step(this.kind, body, input, look, world, deltaSeconds);
    if (next === 'none') this.letGo();
    else this.kind = next;
    return true;
  }

  /**
   * Grabs a ledge or starts climbing after a normal step.
   *
   * @param body Body.
   * @param world Collision world.
   * @returns True when it took hold of the body.
   */
  seek(body: PlayerBodyState, world: PlayerCollisionWorld): boolean {
    if (this.kind !== 'none' || this.regrabRemaining > 0) return false;
    if (this.canClimb && this.climb.start(body, world)) this.kind = 'climb';
    else if (this.mayGrab(body)) this.kind = this.grab(body, world);
    return this.kind !== 'none';
  }

  /**
   * Returns the outward normal of the wall held (for poses and the camera).
   *
   * @returns Unit normal (live reference), meaningful while holding on.
   */
  getWallNormal(): THREE.Vector3 {
    return this.kind === 'climb' ? this.climb.getNormal() : this.hang.getNormal();
  }

  /**
   * Returns whether an airborne body may grab a ledge: upright enough, near the
   * top of a jump or falling, and moving into a wall.
   *
   * @param body Body.
   * @returns True when a grab may be tried.
   */
  private mayGrab(body: PlayerBodyState): boolean {
    if (body.getIsGrounded()) return false;
    if (body.getUp().angleTo(THREE.Object3D.DEFAULT_UP) > PLAYER_STANCE_GRAB_MAX_TILT_RADIANS) return false;
    if (body.getVerticalVelocity() > PLAYER_STANCE_GRAB_MAX_RISE_SPEED_METERS_PER_SECOND) return false;
    const wall = body.copyWallNormalTo(this.toward);
    if (wall.lengthSq() < 1e-6) return false;
    return -body.copyMoveIntentTo(this.intent).dot(wall) > GRAB_MIN_INTENT;
  }

  /**
   * Grabs the ledge above the wall touched and hangs from it, or climbs right
   * over a ledge already below the chest.
   *
   * @param body Body.
   * @param world Collision world.
   * @returns 'hang', 'pull', or 'none' when no ledge is there.
   */
  private grab(body: PlayerBodyState, world: PlayerCollisionWorld): PlayerStanceKind {
    const facing = this.toward.negate();
    const low = PLAYER_STANCE_GRAB_MIN_RISE_METERS;
    if (this.hang.grab(body, world, facing, low, PLAYER_STANCE_GRAB_MAX_RISE_METERS)) return 'hang';
    return this.hang.pullOver(body, world, facing, PLAYER_STANCE_MANTLE_MIN_RISE_METERS, low) ? 'pull' : 'none';
  }
}
