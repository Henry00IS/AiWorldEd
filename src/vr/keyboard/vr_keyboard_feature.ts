import * as THREE from 'three';
import type { PlayerBallSystem } from '@/player/ball/player_ball_system.js';
import {
  PLAYER_KEYBOARD_KEY_COUNT,
  PLAYER_KEYBOARD_LOWEST_PITCH,
} from '@/player/keyboard/player_keyboard_constants.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAND_TIPS } from '@/vr/hands/vr_hand_joints.js';
import { VR_HAPTIC_TICK, vrHapticPulse } from '@/vr/input/vr_haptics.js';
import type { VrLocomotion } from '@/vr/locomotion/vr_locomotion.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import { vrKeyboardKeyAt, vrKeyboardTipPresses, type VrKeyboardKeyHit } from './vr_keyboard_keys.js';

/** How far the player may walk from the keyboard before it is put away. */
const VR_KEYBOARD_WALK_OFF_METERS = 0.9;

/** Fingertips tracked per hand. */
const VR_KEYBOARD_TIPS_PER_HAND = VR_HAND_TIPS.length;

/**
 * The keyboard toy played with real fingers: each fingertip (tracked or of the
 * controller hand) that sinks into a key top plays that key. The left Y button
 * sets the keyboard up in front of the player or puts it away.
 */
export class VrKeyboardFeature implements VrFeature {
  private readonly tipKeys = new Int16Array(VR_KEYBOARD_TIPS_PER_HAND * 2).fill(-1);
  private readonly keyHolders = new Uint8Array(PLAYER_KEYBOARD_KEY_COUNT);
  private readonly inverse = new THREE.Matrix4();
  private readonly tip = new THREE.Vector3();
  private readonly head = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly hit: VrKeyboardKeyHit = { key: -1, top: 0 };
  private isLocking = false;
  private isToggleRequested = false;

  /**
   * Creates the feature.
   *
   * @param balls Toy system that owns the keyboard.
   * @param locomotion Locomotion (held still while the keyboard is up).
   * @param preload Prepares the keyboard's sounds now, before the first headset
   *   frame (the first choir setup takes hundreds of milliseconds).
   */
  constructor(
    private readonly balls: PlayerBallSystem,
    private readonly locomotion: VrLocomotion,
    preload: () => void = () => undefined,
  ) {
    preload();
  }

  /** @inheritdoc */
  update(context: VrFrameContext): void {
    if (this.isToggleRequested || context.hands.left.slot.input.wasPressed('secondary')) this.toggle(context);
    this.isToggleRequested = false;
    const keyboard = this.balls.getKeyboards().getLocal();
    const pose = keyboard?.getPose();
    if (!keyboard || !pose) return this.idle();
    if (this.isWalkedOff(pose.feet)) return this.putAway();
    this.lockSet(true);
    keyboard.model.root.updateMatrixWorld();
    this.inverse.copy(keyboard.model.root.matrixWorld).invert();
    const now = this.balls.now();
    this.handPlay(context.hands.left, 0, now);
    this.handPlay(context.hands.right, VR_KEYBOARD_TIPS_PER_HAND, now);
  }

  /** Asks for a toggle on the next frame (from the workbench). */
  toggleRequest(): void {
    this.isToggleRequested = true;
  }

  /**
   * Sets the keyboard up in front of the head, or puts it away.
   *
   * @param context Frame context.
   */
  toggle(context: VrFrameContext): void {
    if (this.balls.getKeyboards().getLocal()) return this.putAway();
    context.rig.copyHeadWorldTo(this.head);
    context.rig.camera.getWorldDirection(this.forward);
    this.balls.placeKeyboard(this.head, Math.atan2(this.forward.x, this.forward.z));
  }

  /**
   * Tells whether the player walked away from the keyboard.
   *
   * @param feet Where the player stood when it was placed.
   * @returns True when too far.
   */
  private isWalkedOff(feet: THREE.Vector3): boolean {
    const body = this.locomotion.body.getFeetPosition();
    return Math.hypot(body.x - feet.x, body.z - feet.z) > VR_KEYBOARD_WALK_OFF_METERS;
  }

  /**
   * Plays one hand's fingertips.
   *
   * @param hand Hand.
   * @param first First slot of its tips.
   * @param now Toy clock.
   */
  private handPlay(hand: VrHand, first: number, now: number): void {
    for (let finger = 0; finger < VR_KEYBOARD_TIPS_PER_HAND; finger++) {
      const key = hand.pose.isValid() ? this.tipKey(hand, finger, first + finger) : -1;
      this.tipSet(first + finger, key, now, hand);
      hand.view.tipLight(finger, key >= 0);
    }
  }

  /**
   * Finds the key a fingertip presses.
   *
   * @param hand Hand.
   * @param finger Finger, thumb first.
   * @param slot Tip slot.
   * @returns Key index, or -1.
   */
  private tipKey(hand: VrHand, finger: number, slot: number): number {
    const joint = VR_HAND_TIPS[finger] ?? 0;
    hand.pose.copyJointTo(joint, this.tip).applyMatrix4(this.inverse);
    if (!vrKeyboardKeyAt(this.tip, this.hit)) return -1;
    const bottom = this.tip.y - (hand.pose.radii[joint] ?? 0);
    const wasPressing = this.tipKeys[slot] === this.hit.key;
    return vrKeyboardTipPresses(bottom, this.hit.top, wasPressing) ? this.hit.key : -1;
  }

  /**
   * Moves a fingertip to a key (or off), playing and releasing keys as the
   * number of fingertips on them changes.
   *
   * @param slot Tip slot.
   * @param key New key, or -1.
   * @param now Toy clock.
   * @param hand Hand (for the haptic tick), or null.
   */
  private tipSet(slot: number, key: number, now: number, hand: VrHand | null): void {
    const previous = this.tipKeys[slot] ?? -1;
    if (previous === key) return;
    this.tipKeys[slot] = key;
    if (previous >= 0) this.holderChange(previous, -1, now);
    if (key < 0) return;
    this.holderChange(key, 1, now);
    if (hand) vrHapticPulse(hand.slot, VR_HAPTIC_TICK);
  }

  /**
   * Counts the fingertips on a key, playing it on the first and releasing it
   * after the last.
   *
   * @param key Key index.
   * @param change +1 or -1.
   * @param now Toy clock.
   */
  private holderChange(key: number, change: number, now: number): void {
    const before = this.keyHolders[key] ?? 0;
    const after = Math.max(0, before + change);
    this.keyHolders[key] = after;
    if (before === 0 && after > 0) this.balls.keyboardKey(PLAYER_KEYBOARD_LOWEST_PITCH + key, true, now);
    if (before > 0 && after === 0) this.balls.keyboardKey(PLAYER_KEYBOARD_LOWEST_PITCH + key, false, now);
  }

  /** Lets go of every key and the locomotion. */
  private idle(): void {
    const now = this.balls.now();
    for (let slot = 0; slot < this.tipKeys.length; slot++) this.tipSet(slot, -1, now, null);
    this.lockSet(false);
  }

  /**
   * Holds the locomotion still while the keyboard is up (only lets go of a hold
   * it made).
   *
   * @param isLocked Whether to hold it.
   */
  private lockSet(isLocked: boolean): void {
    if (this.isLocking === isLocked) return;
    this.isLocking = isLocked;
    this.locomotion.setLocked(isLocked);
  }

  /** Puts the keyboard away. */
  private putAway(): void {
    this.idle();
    this.balls.putAwayKeyboard();
  }

  /** @inheritdoc */
  dispose(): void {
    this.putAway();
  }
}
