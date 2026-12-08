import * as THREE from 'three';
import { PLAYER_COLLIDER_RADIUS_METERS } from '@/player/player_constants.js';
import {
  PLAYER_STANCE_HANG_BELOW_TOP_METERS,
  PLAYER_STANCE_WALL_GAP_METERS,
} from '@/player/stance/player_stance_constants.js';
import type { PlayerStanceKind } from '@/player/stance/player_stance_kind.js';
import type { PlayerCharacterHandTargets } from './player_character_hand_targets.js';

const WALL_METERS = PLAYER_COLLIDER_RADIUS_METERS + PLAYER_STANCE_WALL_GAP_METERS;
const LEAN_METERS = 0.22;
const LEAN_IN_PER_SECOND = 10;
const LEAN_OUT_PER_SECOND = 6;
const HAND_SIDE_METERS = 0.22;
const EDGE_HAND_HEIGHT_METERS = PLAYER_STANCE_HANG_BELOW_TOP_METERS + 0.03;
const EDGE_HAND_FORWARD_METERS = WALL_METERS + 0.02;
const WALL_HAND_HEIGHT_METERS = 1.75;
const WALL_HAND_FORWARD_METERS = WALL_METERS - 0.03;
const STEP_METERS = 0.14;
const SETTLE_METERS = 0.05;
const LEAD_METERS = 0.1;
const REACH_SECONDS = 0.14;
const REACH_ARC_METERS = 0.06;
const MOVING_METERS_PER_SECOND = 0.2;
const MOTION_FOLLOW_PER_SECOND = 12;
const TIE_METERS = 1e-3;

/** One hand holding on: where it grips, or the reach to the next grip. */
interface HoldHand {
  /** Side of the body (+1 left, -1 right). */
  side: number;
  /** World grip (where it holds, or the reach's start). */
  grip: THREE.Vector3;
  /** Reach progress (1: holding the grip). */
  reach: number;
  /** World position this frame. */
  at: THREE.Vector3;
}

/**
 * Creates a hand holding nothing yet.
 *
 * @param side Side of the body (+1 left, -1 right).
 * @returns Hand.
 */
function holdHand(side: number): HoldHand {
  return { side, grip: new THREE.Vector3(), reach: 1, at: new THREE.Vector3() };
}

/** Planar speed a hand taking hold is heard at (as loud as a walking step). */
export const PLAYER_CHARACTER_HOLD_HANDS_GRIP_SPEED = 2;

/** Receives a hand taking hold of a grip, at the grip in the world. */
export type PlayerCharacterHoldHandsGrip = (at: THREE.Vector3) => void;

const scratchLocal = new THREE.Vector3();
const scratchIdeal = new THREE.Vector3();
const scratchMotion = new THREE.Vector3();
const scratchInverse = new THREE.Quaternion();

/**
 * Hands of a character holding on, planted where they grip: on the ledge's edge
 * while hanging, on the wall while climbing. As the body moves (shimmying along
 * the edge, climbing up, down or sideways), the hand left farthest behind lets
 * go and reaches past the other to a new grip ahead, so the hands go over in
 * turns. While pulling up they stay on their grips, so they end low as the body
 * rises. The body is drawn leaned into the wall (so straight arms reach the
 * edge). Derived from the stance and the body's motion alone, so remote players
 * show it too, and each hand taking hold is heard (a footstep at the grip).
 */
export class PlayerCharacterHoldHands implements PlayerCharacterHandTargets {
  private readonly grip: PlayerCharacterHoldHandsGrip;
  private kind: PlayerStanceKind = 'none';
  private lean = 0;
  private readonly left = holdHand(1);
  private readonly right = holdHand(-1);
  private readonly hands: readonly HoldHand[] = [this.left, this.right];
  private readonly lastFeet = new THREE.Vector3();
  private readonly motion = new THREE.Vector3();

  /**
   * Creates hands holding nothing.
   *
   * @param grip Receives each hand taking hold (grabbing on, or ending a
   *   reach).
   */
  constructor(grip: PlayerCharacterHoldHandsGrip = () => undefined) {
    this.grip = grip;
  }

  /**
   * Updates the hold for a frame: leans the root into the wall and moves the
   * hands.
   *
   * @param root Character root, already placed at the feet (leaned in here).
   * @param kind Stance.
   * @param deltaSeconds Frame time.
   * @returns These hands while holding on, else null.
   */
  update(root: THREE.Object3D, kind: PlayerStanceKind, deltaSeconds: number): this | null {
    root.updateWorldMatrix(true, false);
    this.follow(root, deltaSeconds);
    this.leanIn(root, kind, deltaSeconds);
    const began = this.kind === 'none';
    this.kind = kind;
    if (kind === 'none') return null;
    this.hands.forEach((hand) => (began ? this.plant(root, hand) : this.hold(root, hand, deltaSeconds)));
    if (kind !== 'pull') this.step(root);
    return this;
  }

  /**
   * Copies the wrist targets in world space.
   *
   * @param left Left wrist destination.
   * @param right Right wrist destination.
   * @returns False when not holding on.
   */
  copyHandTargetsTo(left: THREE.Vector3, right: THREE.Vector3): boolean {
    if (this.kind === 'none') return false;
    left.copy(this.left.at);
    right.copy(this.right.at);
    return true;
  }

  /**
   * Tracks the body's motion in its own frame (smoothed), from where its feet
   * were drawn last frame.
   *
   * @param root Character root (before the lean).
   * @param deltaSeconds Frame time.
   */
  private follow(root: THREE.Object3D, deltaSeconds: number): void {
    const feet = root.getWorldPosition(scratchLocal);
    scratchMotion.subVectors(feet, this.lastFeet).divideScalar(Math.max(deltaSeconds, 1e-3));
    this.lastFeet.copy(feet);
    if (this.kind === 'none') scratchMotion.set(0, 0, 0);
    scratchMotion.applyQuaternion(root.getWorldQuaternion(scratchInverse).invert()).setZ(0);
    this.motion.lerp(scratchMotion, 1 - Math.exp(-MOTION_FOLLOW_PER_SECOND * deltaSeconds));
  }

  /**
   * Leans the drawn body into the wall while hanging or climbing, easing back
   * out while pulling up and after letting go.
   *
   * @param root Character root.
   * @param kind Stance.
   * @param deltaSeconds Frame time.
   */
  private leanIn(root: THREE.Object3D, kind: PlayerStanceKind, deltaSeconds: number): void {
    const leaning = kind === 'hang' || kind === 'climb';
    const rate = leaning ? LEAN_IN_PER_SECOND : LEAN_OUT_PER_SECOND;
    this.lean += ((leaning ? LEAN_METERS : 0) - this.lean) * (1 - Math.exp(-rate * deltaSeconds));
    if (this.lean < 1e-3 && !leaning) this.lean = 0;
    root.translateZ(this.lean);
    root.updateMatrixWorld(true);
  }

  /**
   * Writes where a hand would grip with the body still, in the root's frame.
   *
   * @param side Side of the body (+1 left, -1 right).
   * @param out Destination.
   * @returns The destination.
   */
  private ideal(side: number, out: THREE.Vector3): THREE.Vector3 {
    const edge = this.kind !== 'climb';
    const height = edge ? EDGE_HAND_HEIGHT_METERS : WALL_HAND_HEIGHT_METERS;
    const forward = (edge ? EDGE_HAND_FORWARD_METERS : WALL_HAND_FORWARD_METERS) - this.lean;
    return out.set(side * HAND_SIDE_METERS, height, forward);
  }

  /**
   * Grips at once where the hand would hold (just grabbed on).
   *
   * @param root Character root.
   * @param hand Hand.
   */
  private plant(root: THREE.Object3D, hand: HoldHand): void {
    root.localToWorld(this.ideal(hand.side, hand.grip));
    hand.at.copy(hand.grip);
    hand.reach = 1;
    this.grip(hand.grip);
  }

  /**
   * Keeps a hand on its grip, or moves it along its reach, an arc off the wall
   * toward the next grip (which moves on with the body). The grip stays on the
   * edge's height and the wall's face as the body moves.
   *
   * @param root Character root.
   * @param hand Hand.
   * @param deltaSeconds Frame time.
   */
  private hold(root: THREE.Object3D, hand: HoldHand, deltaSeconds: number): void {
    this.onSurface(root, hand.grip);
    if (hand.reach >= 1) {
      hand.at.copy(hand.grip);
      return;
    }
    hand.reach = Math.min(1, hand.reach + deltaSeconds / REACH_SECONDS);
    const along = THREE.MathUtils.smoothstep(hand.reach, 0, 1);
    const target = this.next(hand, scratchIdeal);
    root.worldToLocal(scratchLocal.copy(hand.grip)).lerp(target, along);
    scratchLocal.z -= Math.sin(hand.reach * Math.PI) * REACH_ARC_METERS;
    root.localToWorld(hand.at.copy(scratchLocal));
    if (hand.reach < 1) return;
    root.localToWorld(hand.grip.copy(target));
    this.grip(hand.grip);
  }

  /**
   * Keeps a world grip on the held surface: the edge's height and the wall's
   * face while hanging, the wall's face while climbing (pulling up leaves it
   * be).
   *
   * @param root Character root.
   * @param grip World grip (moved).
   */
  private onSurface(root: THREE.Object3D, grip: THREE.Vector3): void {
    if (this.kind === 'pull') return;
    const local = root.worldToLocal(grip);
    const ideal = this.ideal(1, scratchIdeal);
    local.z = ideal.z;
    if (this.kind === 'hang') local.y = ideal.y;
    root.localToWorld(local);
  }

  /**
   * Writes the grip a reaching hand goes to: where it would hold, led ahead
   * along the body's motion.
   *
   * @param hand Hand.
   * @param out Destination (root frame).
   * @returns The destination.
   */
  private next(hand: HoldHand, out: THREE.Vector3): THREE.Vector3 {
    this.ideal(hand.side, out);
    const speed = this.motion.length();
    if (speed > MOVING_METERS_PER_SECOND) out.addScaledVector(this.motion, LEAD_METERS / speed);
    return out;
  }

  /**
   * Lets the hand farthest from where it would hold go for a new grip once it
   * is a stride off (a little off while still), while the other one holds; on a
   * tie the hand on the side moved toward leads.
   *
   * @param root Character root.
   */
  private step(root: THREE.Object3D): void {
    if (this.hands.some((hand) => hand.reach < 1)) return;
    const limit = this.motion.length() > MOVING_METERS_PER_SECOND ? STEP_METERS : SETTLE_METERS;
    let farthest: HoldHand | null = null;
    let distance = limit;
    for (const hand of this.hands) {
      const off = root.worldToLocal(scratchLocal.copy(hand.grip)).distanceTo(this.ideal(hand.side, scratchIdeal));
      const score = off + (hand.side * this.motion.x > 0 ? TIE_METERS : 0);
      if (score > distance) [farthest, distance] = [hand, score];
    }
    if (farthest) farthest.reach = 0;
  }
}
