import * as THREE from 'three';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrMoveDirection } from '@/vr/comfort/vr_comfort_settings.js';
import type { VrHandSlot } from '@/vr/input/vr_hand_slot.js';
import type { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import { VrLocomotionBody } from './vr_locomotion_body.js';
import { VrLocomotionSnapTurn } from './vr_locomotion_snap_turn.js';
import { VrLocomotionTeleport } from './vr_locomotion_teleport.js';

/**
 * Horizontal share of the left controller's pointing below which the stick
 * follows the head (the controller points almost straight up or down).
 */
export const VR_LOCOMOTION_STEER_HORIZONTAL_MIN = 0.25;

/**
 * Getting around in VR: the left stick walks where the player looks, or where
 * the left controller points when the player picks the hand (clicked in, it
 * runs), the right stick turns in 45 degree snaps sideways and aims a teleport
 * forward, A or X jumps, and walking in the play space moves the body through
 * the level's collision.
 */
export class VrLocomotion {
  readonly body = new VrLocomotionBody();
  private readonly snapTurn = new VrLocomotionSnapTurn();
  private readonly teleport: VrLocomotionTeleport;
  private readonly origin = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private isLocked = false;
  private moveDirection: VrMoveDirection = 'head';

  /**
   * Creates the locomotion.
   *
   * @param layer Helper layer for the teleport aim.
   */
  constructor(layer: PlayerHelperLayer) {
    this.teleport = new VrLocomotionTeleport(layer);
  }

  /**
   * Tells whether the right stick aims a teleport (the hand's laser yields).
   *
   * @returns True while aiming.
   */
  getIsTeleportAiming(): boolean {
    return this.teleport.getIsAiming();
  }

  /**
   * Tells whether the keyboard (or another feature) holds the body still.
   *
   * @returns True while locked.
   */
  getIsLocked(): boolean {
    return this.isLocked;
  }

  /**
   * Moves the body to a teleport target and the play space under it.
   *
   * @param rig Play space.
   * @param target Feet target.
   * @param world Collision world.
   */
  teleportTo(rig: VrRig, target: THREE.Vector3, world: PlayerCollisionWorld): void {
    this.body.placeAt(target, this.body.look.getYawRadians(), world);
    rig.placeUnderHead(this.body.getFeetPosition());
  }

  /**
   * Picks what the left stick's forward follows.
   *
   * @param direction Head or hand.
   */
  moveDirectionSet(direction: VrMoveDirection): void {
    this.moveDirection = direction;
  }

  /**
   * Tells what the left stick's forward follows.
   *
   * @returns Head or hand.
   */
  getMoveDirection(): VrMoveDirection {
    return this.moveDirection;
  }

  /**
   * Holds the body on its spot (playing the keyboard) or frees it.
   *
   * @param locked True to hold it.
   */
  setLocked(locked: boolean): void {
    this.isLocked = locked;
    if (locked) this.teleport.cancel();
  }

  /**
   * Advances one frame.
   *
   * @param rig Play space with this frame's head and hand poses.
   * @param hands Hands with this frame's buttons.
   * @param world Level collision.
   * @param deltaSeconds Frame time.
   */
  update(rig: VrRig, hands: VrHandSlots, world: PlayerCollisionWorld, deltaSeconds: number): void {
    this.teleportUpdate(rig, hands, world);
    this.snapTurnUpdate(rig, hands);
    const left = hands.off().input;
    const stickX = this.isLocked ? 0 : left.values.stickX;
    const stickY = this.isLocked ? 0 : left.values.stickY;
    const jump = left.isHeld('primary');
    this.body.controls.set(stickX, stickY, left.isHeld('stick'), jump && !this.isLocked);
    this.body.steerYawSet(this.steerYawRead(hands.off()));
    this.body.update(rig, world, deltaSeconds);
  }

  /**
   * Reads the heading the left controller points along (flattened), when the
   * stick follows the hand and the controller does not point up or down.
   *
   * @param left Left hand.
   * @returns Heading, or null to follow the head.
   */
  private steerYawRead(left: VrHandSlot): number | null {
    if (this.moveDirection !== 'hand' || !left.isConnected()) return null;
    left.copyRayDirectionTo(this.direction);
    if (Math.hypot(this.direction.x, this.direction.z) < VR_LOCOMOTION_STEER_HORIZONTAL_MIN) return null;
    return Math.atan2(this.direction.x, this.direction.z);
  }

  /**
   * Aims and takes a teleport with the right stick.
   *
   * @param rig Play space.
   * @param hands Hands.
   * @param world Level collision.
   */
  private teleportUpdate(rig: VrRig, hands: VrHandSlots, world: PlayerCollisionWorld): void {
    const right = hands.main();
    if (this.isLocked || !right.isConnected()) return this.teleport.cancel();
    right.copyRayOriginTo(this.origin);
    right.copyRayDirectionTo(this.direction);
    const target = this.teleport.update(right.input.values.stickY, this.origin, this.direction, world);
    if (target) this.teleportTo(rig, target, world);
  }

  /**
   * Snap turns with the right stick around the head.
   *
   * @param rig Play space.
   * @param hands Hands.
   */
  private snapTurnUpdate(rig: VrRig, hands: VrHandSlots): void {
    const turn = this.snapTurn.update(hands.main().input.values.stickX, this.teleport.getIsAiming());
    if (turn !== 0) this.turnBy(rig, turn);
  }

  /**
   * Turns the play space around the head (a snap turn).
   *
   * @param rig Play space.
   * @param radians Turn, positive to the left.
   */
  turnBy(rig: VrRig, radians: number): void {
    rig.setYawRadians(rig.getYawRadians() + radians);
    rig.placeUnderHead(this.body.getFeetPosition());
  }

  /** Removes the teleport aim. */
  dispose(): void {
    this.teleport.dispose();
  }
}
