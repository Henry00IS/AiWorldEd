import * as THREE from 'three';
import { vrHandGestureEdgeUp, vrHandPalmNormal } from '@/vr/hands/vr_hand_gestures.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import type { VrLocomotion } from './vr_locomotion.js';
import { VR_LOCOMOTION_SNAP_TURN_RADIANS } from './vr_locomotion_constants.js';

/** Sideways hand speed that turns (meters per second, across the view). */
export const VR_HAND_TURN_SPEED = 0.9;

/** How long a hand must stand on its edge before a swipe counts (seconds). */
export const VR_HAND_TURN_SETTLE_SECONDS = 0.15;

/** Pause after a turn before the next one (seconds). */
export const VR_HAND_TURN_COOLDOWN_SECONDS = 0.45;

/** How much of each frame's speed the smoothed speed takes. */
const VR_HAND_TURN_SMOOTHING = 0.5;

/** Palm toward the eyes (cosine) above which the hand is ignored. */
const VR_HAND_TURN_FACING_HEAD = 0.75;

/** One hand's gesture state. */
interface VrHandTurnTrack {
  isEdgeUp: boolean;
  upSeconds: number;
  across: number;
  speed: number;
}

/**
 * Snap turn for tracked hands with no controller: hold a hand on its edge
 * (thumb up, like a handshake) and swipe it sideways; the view turns 45 degrees
 * that way. It never needs a pinch and ignores a palm turned to the face, so it
 * cannot be the Quest system gesture (palm to the face, then pinch), and a
 * pinch on the edge stays the hand teleport.
 */
export class VrLocomotionHandTurn implements VrFeature {
  private readonly tracks = new Map<VrHand, VrHandTurnTrack>();
  private cooldown = 0;
  private readonly head = new THREE.Vector3();
  private readonly palm = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();

  /** @param locomotion Body locomotion (turns go through it). */
  constructor(private readonly locomotion: VrLocomotion) {}

  /**
   * Reads the swipe on both hands.
   *
   * @param context Frame context.
   */
  update(context: VrFrameContext): void {
    this.cooldown = Math.max(0, this.cooldown - context.deltaSeconds);
    this.rightRead(context.rig);
    for (const hand of context.hands.both) this.handUpdate(hand, context);
  }

  /**
   * Reads the head's horizontal right direction.
   *
   * @param rig Play space.
   */
  private rightRead(rig: VrRig): void {
    rig.copyHeadWorldTo(this.head);
    rig.camera.getWorldDirection(this.right);
    this.right.set(-this.right.z, 0, this.right.x);
    if (this.right.lengthSq() < 1e-6) this.right.set(1, 0, 0);
    this.right.normalize();
  }

  /**
   * Follows one hand and turns on a swipe.
   *
   * @param hand Hand.
   * @param context Frame context.
   */
  private handUpdate(hand: VrHand, context: VrFrameContext): void {
    const track = this.trackGet(hand);
    track.isEdgeUp = this.isEligible(hand, context.rig, track.isEdgeUp);
    if (!track.isEdgeUp) return void (track.upSeconds = 0);
    const across = hand.copyPalmTo(this.palm).sub(this.head).dot(this.right);
    const frameSpeed = track.upSeconds > 0 ? (across - track.across) / Math.max(1e-3, context.deltaSeconds) : 0;
    track.speed += (frameSpeed - track.speed) * VR_HAND_TURN_SMOOTHING;
    track.across = across;
    track.upSeconds += context.deltaSeconds;
    if (track.upSeconds < VR_HAND_TURN_SETTLE_SECONDS || this.cooldown > 0) return;
    if (Math.abs(track.speed) < VR_HAND_TURN_SPEED || this.locomotion.getIsLocked()) return;
    this.locomotion.turnBy(context.rig, -Math.sign(track.speed) * VR_LOCOMOTION_SNAP_TURN_RADIANS);
    this.cooldown = VR_HAND_TURN_COOLDOWN_SECONDS;
    this.tracks.forEach((other) => Object.assign(other, { upSeconds: 0, speed: 0 }));
  }

  /**
   * Tells whether a hand can swipe: tracked, free, on its edge, not pinching
   * and not showing its palm to the face.
   *
   * @param hand Hand.
   * @param rig Play space.
   * @param wasEdgeUp Whether it stood on its edge last frame.
   * @returns True when eligible.
   */
  private isEligible(hand: VrHand, rig: VrRig, wasEdgeUp: boolean): boolean {
    if (!hand.isGestureInput() || hand.owner !== null || hand.select.isHeld()) return false;
    if (!vrHandGestureEdgeUp(hand.pose, wasEdgeUp)) return false;
    const toHead = rig.copyHeadWorldTo(this.normal).sub(hand.copyPalmTo(this.palm)).normalize();
    return vrHandPalmNormal(hand.pose, hand.slot.handedness, this.palm).dot(toHead) < VR_HAND_TURN_FACING_HEAD;
  }

  /**
   * Returns a hand's state, made on first use.
   *
   * @param hand Hand.
   * @returns State.
   */
  private trackGet(hand: VrHand): VrHandTurnTrack {
    let track = this.tracks.get(hand);
    if (!track) this.tracks.set(hand, (track = { isEdgeUp: false, upSeconds: 0, across: 0, speed: 0 }));
    return track;
  }

  /** @inheritdoc */
  dispose(): void {
    this.tracks.clear();
  }
}
