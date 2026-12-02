import * as THREE from 'three';
import type { PhysicsToyKind } from '@/physics/ball/physics_ball_constants.js';
import type { PlayerBallSystem } from '@/player/ball/player_ball_system.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import { playerToyMesh, playerToyMeshDispose } from '@/player/toy/player_toy_models.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAPTIC_PRESS, VR_HAPTIC_TICK, vrHapticPulse, type VrHapticPulse } from '@/vr/input/vr_haptics.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import { VrAngularVelocityTracker } from './vr_angular_velocity_tracker.js';
import { VrVelocityTracker } from './vr_velocity_tracker.js';

/** Owner name of a hand holding a toy. */
export const VR_TOY_OWNER = 'toy';

/** Reach from the palm to a toy's surface that still grabs it. */
const VR_TOY_GRAB_REACH_METERS = 0.12;

/**
 * Throws feel weak without the toy's weight; this makes them land (the release
 * velocity already keeps the swing's peak).
 */
const VR_TOY_THROW_BOOST = 1.2;

/** Fastest throw (meters per second). */
const VR_TOY_THROW_MAX_SPEED = 28;

/** Held toy offset from the palm toward the fingers (meters). */
const VR_TOY_HOLD_OFFSET_METERS = 0.045;

/** Throw speed that knocks the controller at full strength (m/s). */
const VR_TOY_THROW_HAPTIC_FULL_SPEED = 12;

/**
 * Builds the release knock of a throw: a lob barely taps, a hard throw kicks.
 *
 * @param speed Throw speed in meters per second.
 * @returns Haptic pulse.
 */
export function vrToyThrowHaptic(speed: number): VrHapticPulse {
  const strength = Math.min(1, Math.max(0, speed / VR_TOY_THROW_HAPTIC_FULL_SPEED));
  return { intensity: 0.2 + 0.65 * strength, milliseconds: Math.round(15 + 30 * strength) };
}

/** One hand's toy state. */
class VrToyHand {
  readonly tracker = new VrVelocityTracker();
  readonly turning = new VrAngularVelocityTracker();
  kind: PhysicsToyKind | null = null;
  mesh: THREE.Mesh | null = null;
}

/**
 * Toys in VR: squeeze the grip near one of your toys to pick it up, or in empty
 * air to take a fresh one of the picked kind (tennis ball by default); let go
 * mid-swing and it flies off with the hand's real velocity.
 */
export class VrToyFeature implements VrFeature {
  private readonly left = new VrToyHand();
  private readonly right = new VrToyHand();
  private readonly palm = new THREE.Vector3();
  private readonly fingers = new THREE.Vector3();
  private readonly head = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly spin = { velocity: new THREE.Vector3(), orientation: new THREE.Quaternion() };
  private readonly gripTurn = new THREE.Quaternion();

  /**
   * Creates the feature.
   *
   * @param balls Toy system.
   * @param layer Helper layer for held toys.
   */
  constructor(
    private readonly balls: PlayerBallSystem,
    private readonly layer: PlayerHelperLayer,
  ) {}

  /** @inheritdoc */
  update(context: VrFrameContext): void {
    this.handUpdate(context, context.hands.left, this.left);
    this.handUpdate(context, context.hands.right, this.right);
  }

  /**
   * Picks up, carries or throws with one hand.
   *
   * @param context Frame context.
   * @param hand Hand.
   * @param state Its toy state.
   */
  private handUpdate(context: VrFrameContext, hand: VrHand, state: VrToyHand): void {
    hand.copyPalmTo(this.palm);
    if (!hand.slot.isInputBlurred()) this.motionSample(context, hand, state);
    if (state.kind !== null && hand.owner !== VR_TOY_OWNER) return this.drop(state);
    if (state.kind === null && hand.owner === null && hand.grab.wasPressed()) this.pickUp(hand, state);
    if (state.kind === null) return;
    if (!hand.grab.isHeld()) return this.throw(context, hand, state);
    this.holdPlace(hand, state);
  }

  /**
   * Records the hand's motion for the throw. Skipped while the session is not
   * focused: the pose freezes there (often after a stalled frame), so a toy
   * held when a system menu opens flies on with the swing it had instead of
   * dropping dead.
   *
   * @param context Frame context.
   * @param hand Hand.
   * @param state Toy state.
   */
  private motionSample(context: VrFrameContext, hand: VrHand, state: VrToyHand): void {
    state.tracker.push(this.palm, context.nowSeconds);
    state.turning.push(hand.slot.grip.getWorldQuaternion(this.gripTurn), context.nowSeconds);
  }

  /**
   * Takes the nearest own toy into the hand, or a fresh one.
   *
   * @param hand Hand.
   * @param state Toy state.
   */
  private pickUp(hand: VrHand, state: VrToyHand): void {
    const caught = this.balls.grabNearest(this.palm, VR_TOY_GRAB_REACH_METERS);
    const kind = caught ?? this.balls.getHeld() ?? 'tennis';
    state.kind = kind;
    state.mesh = playerToyMesh(kind, this.balls.getOwnColor());
    this.layer.helperAdd(state.mesh);
    hand.owner = VR_TOY_OWNER;
    vrHapticPulse(hand.slot, caught ? VR_HAPTIC_PRESS : VR_HAPTIC_TICK);
    this.holdPlace(hand, state);
  }

  /**
   * Puts the held toy in the palm, a little toward the fingers.
   *
   * @param hand Hand.
   * @param state Toy state.
   */
  private holdPlace(hand: VrHand, state: VrToyHand): void {
    if (!state.mesh) return;
    hand.slot.copyRayDirectionTo(this.fingers);
    state.mesh.position.copy(this.palm).addScaledVector(this.fingers, VR_TOY_HOLD_OFFSET_METERS);
    hand.slot.grip.getWorldQuaternion(state.mesh.quaternion);
  }

  /**
   * Lets the toy fly with the hand's velocity.
   *
   * @param context Frame context.
   * @param hand Hand.
   * @param state Toy state.
   */
  private throw(context: VrFrameContext, hand: VrHand, state: VrToyHand): void {
    const kind = state.kind;
    const mesh = state.mesh;
    if (kind !== null && mesh) {
      state.tracker.velocity(this.velocity).multiplyScalar(VR_TOY_THROW_BOOST).clampLength(0, VR_TOY_THROW_MAX_SPEED);
      state.turning.velocity(this.spin.velocity);
      this.spin.orientation.copy(mesh.quaternion);
      this.balls.releaseWithVelocity(
        context.rig.copyHeadWorldTo(this.head),
        mesh.position,
        this.velocity,
        kind,
        this.spin,
      );
      vrHapticPulse(hand.slot, vrToyThrowHaptic(this.velocity.length()));
    }
    hand.owner = null;
    this.drop(state);
  }

  /**
   * Forgets the held toy without throwing it.
   *
   * @param state Toy state.
   */
  private drop(state: VrToyHand): void {
    if (state.mesh) {
      this.layer.helperRemove(state.mesh);
      playerToyMeshDispose(state.mesh);
    }
    state.mesh = null;
    state.kind = null;
  }

  /** @inheritdoc */
  resume(): void {
    for (const hand of [this.left, this.right]) {
      hand.tracker.reset();
      hand.turning.reset();
    }
  }

  /** @inheritdoc */
  dispose(): void {
    this.drop(this.left);
    this.drop(this.right);
  }
}
