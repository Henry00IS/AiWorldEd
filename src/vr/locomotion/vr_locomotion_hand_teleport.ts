import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import { vrHandGestureEdgeUp, vrHandPalmNormal } from '@/vr/hands/vr_hand_gestures.js';
import { VR_HAND_MIDDLE_PROXIMAL, VR_HAND_WRIST } from '@/vr/hands/vr_hand_joints.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import type { VrLocomotion } from './vr_locomotion.js';
import { VrLocomotionTeleport } from './vr_locomotion_teleport.js';

/** Owner name of a tracked hand aiming a teleport. */
export const VR_HAND_TELEPORT_OWNER = 'hand-teleport';

/**
 * Upward tilt added to the finger direction so a relaxed hand throws the arc
 * ahead (radians).
 */
const VR_HAND_TELEPORT_LIFT_RADIANS = 0.35;

/**
 * Palm toward the eyes (cosine) above which a pinch is left to the headset:
 * looking at your palm and pinching opens the system menu on Quest.
 */
const VR_HAND_TELEPORT_FACING_HEAD = 0.75;

/**
 * Teleport for tracked hands with no controller: hold a hand out like a
 * handshake (on its edge, thumb side up) and pinch to aim the arc along the
 * fingers, let go of the pinch to land. Controllers keep their stick teleport;
 * the gesture only reads hand-tracked hands, and a hand already busy with
 * something else is left alone.
 */
export class VrLocomotionHandTeleport implements VrFeature {
  private readonly teleport: VrLocomotionTeleport;
  private readonly edgeUp = new Map<VrHand, boolean>();
  private aiming: VrHand | null = null;
  private readonly origin = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly side = new THREE.Vector3();

  /**
   * @param locomotion Body locomotion (teleports land through it).
   * @param layer Helper layer for the arc.
   */
  constructor(
    private readonly locomotion: VrLocomotion,
    layer: PlayerHelperLayer,
  ) {
    this.teleport = new VrLocomotionTeleport(layer);
  }

  /**
   * Tells whether a hand is aiming a gesture teleport.
   *
   * @returns True while aiming.
   */
  getIsAiming(): boolean {
    return this.aiming !== null;
  }

  /**
   * Reads the gesture on both hands.
   *
   * @param context Frame context.
   */
  update(context: VrFrameContext): void {
    for (const hand of context.hands.both) this.edgeUpUpdate(hand);
    if (this.aiming) return this.aimUpdate(this.aiming, context);
    for (const hand of context.hands.both) if (this.isStarting(hand, context.rig)) return this.aimStart(hand, context);
  }

  /**
   * Tracks whether a hand stands on its edge.
   *
   * @param hand Hand.
   */
  private edgeUpUpdate(hand: VrHand): void {
    const wasUp = this.edgeUp.get(hand) ?? false;
    this.edgeUp.set(hand, hand.isGestureInput() && vrHandGestureEdgeUp(hand.pose, wasUp));
  }

  /**
   * Tells whether a free tracked hand on its edge just pinched.
   *
   * @param hand Hand.
   * @param rig Play space (for the head).
   * @returns True to start aiming.
   */
  private isStarting(hand: VrHand, rig: VrRig): boolean {
    if (this.locomotion.getIsLocked() || hand.owner !== null) return false;
    if (!(this.edgeUp.get(hand) ?? false) || !hand.select.wasPressed()) return false;
    return !this.isFacingHead(hand, rig);
  }

  /**
   * Tells whether the palm faces the eyes (the headset's own menu gesture).
   *
   * @param hand Hand.
   * @param rig Play space.
   * @returns True when the palm looks at the head.
   */
  private isFacingHead(hand: VrHand, rig: VrRig): boolean {
    const toHead = rig.copyHeadWorldTo(this.side).sub(hand.copyPalmTo(this.origin)).normalize();
    return vrHandPalmNormal(hand.pose, hand.slot.handedness, this.direction).dot(toHead) > VR_HAND_TELEPORT_FACING_HEAD;
  }

  /**
   * Claims a hand and starts the arc.
   *
   * @param hand Hand.
   * @param context Frame context.
   */
  private aimStart(hand: VrHand, context: VrFrameContext): void {
    hand.owner = VR_HAND_TELEPORT_OWNER;
    this.aiming = hand;
    this.aimUpdate(hand, context);
  }

  /**
   * Moves the arc with the hand, and lands when the pinch lets go.
   *
   * @param hand Aiming hand.
   * @param context Frame context.
   */
  private aimUpdate(hand: VrHand, context: VrFrameContext): void {
    const lost = !hand.isGestureInput() || hand.owner !== VR_HAND_TELEPORT_OWNER || this.locomotion.getIsLocked();
    if (lost) return this.stop();
    this.aimRead(hand);
    const target = this.teleport.update(hand.select.isHeld() ? 1 : 0, this.origin, this.direction, context.world);
    if (hand.select.isHeld()) return;
    this.stop();
    if (target) this.locomotion.teleportTo(context.rig, target, context.world);
  }

  /**
   * Reads the arc start (palm) and direction (fingers, tilted up a little).
   *
   * @param hand Hand.
   */
  private aimRead(hand: VrHand): void {
    hand.copyPalmTo(this.origin);
    hand.pose.copyJointTo(VR_HAND_MIDDLE_PROXIMAL, this.direction);
    this.direction.sub(hand.pose.copyJointTo(VR_HAND_WRIST, this.side)).normalize();
    this.side.set(0, 1, 0).cross(this.direction);
    if (this.side.lengthSq() < 1e-6) return;
    this.direction.applyAxisAngle(this.side.normalize(), -VR_HAND_TELEPORT_LIFT_RADIANS);
  }

  /** Hides the arc and frees the hand. */
  private stop(): void {
    this.teleport.cancel();
    if (this.aiming?.owner === VR_HAND_TELEPORT_OWNER) this.aiming.owner = null;
    this.aiming = null;
  }

  /** Frees the hand and removes the arc. */
  dispose(): void {
    this.stop();
    this.teleport.dispose();
  }
}
