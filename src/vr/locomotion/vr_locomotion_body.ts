import * as THREE from 'three';
import type { PlayerBallMotion } from '@/player/ball/player_ball_players.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import { PlayerLookState } from '@/player/look/player_look_state.js';
import { PlayerBodyState } from '@/player/movement/player_body_state.js';
import type { PlayerExternalPlay } from '@/player/player_system.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import { VR_LOCOMOTION_ROOM_STEP_MAX_METERS } from './vr_locomotion_constants.js';
import { VrLocomotionStickControls } from './vr_locomotion_stick_controls.js';

/**
 * The VR player's body: the play-mode character body (gravity, steps, walls,
 * jumps, grapple pulls) moved by the thumbstick relative to where the player
 * looks and by the player walking around their play space, with the play space
 * kept so the head stays right above the body (walking into a wall pushes the
 * view back out of it).
 */
export class VrLocomotionBody implements PlayerExternalPlay {
  readonly body = new PlayerBodyState();
  readonly look = new PlayerLookState();
  readonly controls = new VrLocomotionStickControls();
  private readonly headWorld = new THREE.Vector3();
  private readonly roomStep = new THREE.Vector3();
  private readonly motion = { feet: new THREE.Vector3(), velocity: new THREE.Vector3() };
  private readonly focus: THREE.Vector3[] = [this.body.getFeetPosition()];

  /**
   * Puts the body on a spot.
   *
   * @param feet Feet position.
   * @param yawRadians Facing yaw.
   * @param world Level collision.
   */
  placeAt(feet: THREE.Vector3, yawRadians: number, world: PlayerCollisionWorld): void {
    this.body.resetAt(feet, world, false, yawRadians);
    this.controls.clear();
  }

  /**
   * Advances the body one frame and moves the play space under the head.
   *
   * @param rig Play space with this frame's head pose.
   * @param world Level collision.
   * @param deltaSeconds Frame time.
   */
  update(rig: VrRig, world: PlayerCollisionWorld, deltaSeconds: number): void {
    rig.root.updateMatrixWorld(true);
    this.look.syncFromCamera(rig.camera);
    this.roomStepApply(rig);
    world.setFocus('player', this.focus);
    this.body.update(this.controls, this.look, world, deltaSeconds, true);
    rig.placeUnderHead(this.body.getFeetPosition());
  }

  /**
   * Feeds the head's walk across the play space since the last frame to the
   * body as a step through collision.
   *
   * @param rig Play space.
   */
  private roomStepApply(rig: VrRig): void {
    rig.copyHeadWorldTo(this.headWorld);
    const feet = this.body.getFeetPosition();
    this.roomStep.set(this.headWorld.x - feet.x, 0, this.headWorld.z - feet.z);
    if (this.roomStep.length() > VR_LOCOMOTION_ROOM_STEP_MAX_METERS) return;
    this.body.displaceHorizontally(this.roomStep);
  }

  /**
   * Returns the feet position (live).
   *
   * @returns Feet.
   */
  getFeetPosition(): THREE.Vector3 {
    return this.body.getFeetPosition();
  }

  /** @inheritdoc */
  getBodyMotion(): PlayerBallMotion {
    this.body.copyHorizontalVelocityTo(this.motion.velocity).setY(this.body.getVerticalVelocity());
    this.motion.feet.copy(this.body.getFeetPosition());
    return this.motion;
  }

  /**
   * Returns the body's speed.
   *
   * @returns Meters per second.
   */
  getSpeed(): number {
    return this.getBodyMotion().velocity.length();
  }
}
