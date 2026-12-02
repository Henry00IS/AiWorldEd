import * as THREE from 'three';
import { PlayerBallSystem } from '@/player/ball/player_ball_system.js';
import { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import { VrHands } from '@/vr/hands/vr_hands.js';
import { VrHandSlot, type VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrInputValues } from '@/vr/input/vr_input_hand.js';
import { VrRig } from '@/vr/rig/vr_rig.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import { playerBallFakeLevel } from '../player/ball/player_ball_fake_room.js';

/**
 * Builds a simulated hand slot on plain groups.
 *
 * @param handedness Hand.
 * @returns Slot.
 */
function slotSimulated(handedness: VrHandedness): VrHandSlot {
  const slot = new VrHandSlot(handedness, { ray: new THREE.Group(), grip: new THREE.Group(), hand: new THREE.Group() });
  slot.simulate(true);
  slot.source = slotHapticSource();
  return slot;
}

/** Haptic pulses each simulated controller has received. */
const VR_FEATURE_FIXTURE_PULSES = new WeakMap<XRInputSource, { intensity: number; milliseconds: number }[]>();

/**
 * Builds an input source whose gamepad only records haptic pulses.
 *
 * @returns Input source.
 */
function slotHapticSource(): XRInputSource {
  const pulses: { intensity: number; milliseconds: number }[] = [];
  const pulse = (intensity: number, milliseconds: number): Promise<boolean> => {
    pulses.push({ intensity, milliseconds });
    return Promise.resolve(true);
  };
  const source = { gamepad: { hapticActuators: [{ pulse }] } } as unknown as XRInputSource;
  VR_FEATURE_FIXTURE_PULSES.set(source, pulses);
  return source;
}

/** A headset-free VR frame for feature tests: rig, hands, toys and a level. */
export class VrFeatureFixture {
  readonly helpers = new THREE.Group();
  readonly layer: PlayerHelperLayer = {
    helperAdd: (object) => this.helpers.add(object),
    helperRemove: (object) => this.helpers.remove(object),
  };
  readonly world = new PlayerCollisionWorld();
  readonly rig = new VrRig();
  readonly slots = new VrHandSlots(slotSimulated('left'), slotSimulated('right'));
  readonly hands = new VrHands(this.slots, this.layer);
  readonly balls: PlayerBallSystem;
  private now = 0;

  /** Builds the level and the toy system (Rapier must be loaded). */
  constructor() {
    this.world.activate();
    this.world.setWorldRoot(playerBallFakeLevel());
    this.balls = new PlayerBallSystem({
      view: this.layer,
      collisionWorld: this.world,
      isPlaying: () => true,
      schedule: () => undefined,
      sound: () => undefined,
    });
    this.rig.camera.position.set(0, 1.6, 0);
  }

  /**
   * Places a hand's controller spaces.
   *
   * @param handedness Hand.
   * @param position World position.
   * @param quaternion Orientation (identity aims along -Z).
   */
  handPlace(handedness: VrHandedness, position: THREE.Vector3, quaternion = new THREE.Quaternion()): void {
    const slot = this.slots.get(handedness);
    [slot.grip, slot.ray].forEach((space) => {
      space.position.copy(position);
      space.quaternion.copy(quaternion);
      space.updateMatrixWorld(true);
    });
  }

  /**
   * Makes a simulated hand stand for a bare tracked hand (gestures act).
   *
   * @param handedness Hand.
   */
  bareHand(handedness: VrHandedness): void {
    this.slots.get(handedness).isSimulatedBareHand = true;
  }

  /**
   * Sets a hand's buttons for the next frame.
   *
   * @param handedness Hand.
   * @param values Values.
   */
  buttons(handedness: VrHandedness, values: Partial<VrInputValues>): void {
    this.slots.get(handedness).simulateValues(values);
  }

  /**
   * Returns the haptic pulses a hand's controller has received.
   *
   * @param handedness Hand.
   * @returns Pulses in order.
   */
  hapticPulseList(handedness: VrHandedness): readonly { intensity: number; milliseconds: number }[] {
    const source = this.slots.get(handedness).source;
    return (source && VR_FEATURE_FIXTURE_PULSES.get(source)) ?? [];
  }

  /**
   * Counts the haptic pulses a hand's controller has received.
   *
   * @param handedness Hand.
   * @returns Number of pulses.
   */
  hapticPulses(handedness: VrHandedness): number {
    return this.hapticPulseList(handedness).length;
  }

  /**
   * Runs one frame of the features.
   *
   * @param features Features in order.
   * @param deltaSeconds Frame time.
   * @param poseEdit Changes the hand poses before the features run.
   * @returns The frame context.
   */
  frame(features: readonly VrFeature[], deltaSeconds = 1 / 90, poseEdit?: () => void): VrFrameContext {
    this.now += deltaSeconds;
    this.rig.root.updateMatrixWorld(true);
    this.slots.sample();
    this.hands.update(deltaSeconds);
    poseEdit?.();
    const context: VrFrameContext = {
      rig: this.rig,
      slots: this.slots,
      hands: this.hands,
      world: this.world,
      deltaSeconds,
      nowSeconds: this.now,
    };
    features.forEach((feature) => feature.update(context));
    return context;
  }
}
