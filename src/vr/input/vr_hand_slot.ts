import { vrInputSettings } from './vr_input_settings.js';
import { vrRawInputLog } from './vr_raw_input_log.js';
import * as THREE from 'three';
import {
  VR_INPUT_ANALOG,
  VR_INPUT_GRIP_FORCE,
  VrInputHand,
  vrInputValuesFromGamepad,
  vrInputValuesIdle,
  type VrInputValues,
} from './vr_input_hand.js';

/** Which hand a slot follows. */
export type VrHandedness = 'left' | 'right';

/** Values of a hand with nothing pressed. */
const VR_HAND_SLOT_IDLE: Readonly<VrInputValues> = vrInputValuesIdle();

/** Aim direction of the ray space. */
const VR_HAND_SLOT_RAY_FORWARD = new THREE.Vector3(0, 0, -1);

/**
 * One of the player's hands: its WebXR input source, the spaces the renderer
 * keeps posed (aim ray, grip, tracked hand joints, all children of the play
 * space) and its buttons. A simulated hand poses the same spaces itself.
 */
export class VrHandSlot {
  readonly input = new VrInputHand();
  ray: THREE.Object3D;
  grip: THREE.Object3D;
  hand: THREE.Object3D;
  source: XRInputSource | null = null;
  /** True while the hand is driven by the Debug Menu instead of a headset. */
  isSimulated = false;
  /**
   * True when a simulated hand stands for a bare tracked hand, not a
   * controller.
   */
  isSimulatedBareHand = false;
  private readonly values: VrInputValues = vrInputValuesIdle();
  private isBlurred = false;

  /**
   * Creates a slot.
   *
   * @param handedness Hand.
   * @param spaces Aim, grip and hand spaces (the renderer's, or plain groups
   *   for a simulated hand).
   * @param spaces.ray Aim ray space.
   * @param spaces.grip Grip space.
   * @param spaces.hand Tracked hand space.
   */
  constructor(
    readonly handedness: VrHandedness,
    spaces: { ray: THREE.Object3D; grip: THREE.Object3D; hand: THREE.Object3D },
  ) {
    this.ray = spaces.ray;
    this.grip = spaces.grip;
    this.hand = spaces.hand;
  }

  /**
   * Tells whether the slot has a live input source (or a simulated one).
   *
   * @returns True when connected.
   */
  isConnected(): boolean {
    return this.source !== null || this.isSimulated;
  }

  /**
   * Moves the hand onto a connected input source and its spaces.
   *
   * @param source Input source, or null when it disconnected.
   * @param spaces Its aim, grip and hand spaces.
   * @param spaces.ray Aim space.
   * @param spaces.grip Grip space.
   * @param spaces.hand Hand space.
   */
  bind(
    source: XRInputSource | null,
    spaces: { ray: THREE.Object3D; grip: THREE.Object3D; hand: THREE.Object3D } | null,
  ): void {
    this.source = source;
    this.input.gripThresholdsSet(vrHandSlotIsForceGrip(source) ? VR_INPUT_GRIP_FORCE : VR_INPUT_ANALOG);
    if (spaces) {
      this.ray = spaces.ray;
      this.grip = spaces.grip;
      this.hand = spaces.hand;
    }
    this.input.reset();
  }

  /**
   * Tells whether this hand holds a controller with buttons. Every action then
   * comes from the buttons and sticks; finger tracking (Index Knuckles) only
   * moves the drawn hand.
   *
   * @returns True for a controller or the simulator.
   */
  isController(): boolean {
    if (this.isSimulated) return !this.isSimulatedBareHand;
    return vrHandSlotIsController(this.source);
  }

  /**
   * Tells whether the input source reports finger joints (bare hands, or
   * controllers that track fingers such as Index Knuckles).
   *
   * @returns True with finger joints.
   */
  isHandTracked(): boolean {
    return this.source?.hand !== undefined && this.source?.hand !== null;
  }

  /**
   * Blocks or unblocks this hand's input: while the session is not focused (a
   * system menu over it, the headset taken off) every button reads let go, so
   * held grabs and drags end, and the hand's gestures are ignored.
   *
   * @param isBlurred True while the session is not focused.
   */
  blurSet(isBlurred: boolean): void {
    this.isBlurred = isBlurred;
  }

  /**
   * Tells whether this hand's input is blocked (session not focused).
   *
   * @returns True while blurred.
   */
  isInputBlurred(): boolean {
    return this.isBlurred;
  }

  /**
   * Reads this frame's buttons from the input source's gamepad (none for
   * tracked hands, whose pinch is read from the fingers); all let go while the
   * session is not focused.
   */
  sampleFromSource(): void {
    const gamepad = this.isSimulated ? undefined : this.source?.gamepad;
    if (gamepad) vrRawInputLog.record(this.handedness, this.isDominant(), gamepad, this.isBlurred);
    if (this.isBlurred) return this.input.sample(VR_HAND_SLOT_IDLE);
    if (this.isSimulated) return this.input.sample(this.values);
    if (gamepad) this.input.sample(vrInputValuesFromGamepad(gamepad, this.values));
    else this.input.sample(Object.assign(this.values, VR_HAND_SLOT_IDLE));
  }

  /**
   * Tells whether this is the dominant hand (Debug Menu > VR > Dominant Hand).
   *
   * @returns True for the dominant hand.
   */
  isDominant(): boolean {
    return vrInputSettings.getDominant() === this.handedness;
  }

  /**
   * Turns the slot into a simulated controller (no headset): its buttons come
   * from simulateValues and its spaces are moved by the simulator.
   *
   * @param isSimulated Whether it is simulated.
   */
  simulate(isSimulated: boolean): void {
    this.isSimulated = isSimulated;
    Object.assign(this.values, VR_HAND_SLOT_IDLE);
    this.input.reset();
  }

  /**
   * Sets the buttons a simulated controller reports next frame.
   *
   * @param values Button values (copied).
   */
  simulateValues(values: Partial<VrInputValues>): void {
    Object.assign(this.values, values);
  }

  /**
   * Writes the aim ray origin in world space.
   *
   * @param target Destination.
   * @returns The target.
   */
  copyRayOriginTo(target: THREE.Vector3): THREE.Vector3 {
    return target.setFromMatrixPosition(this.ray.matrixWorld);
  }

  /**
   * Writes the unit aim direction in world space.
   *
   * @param target Destination.
   * @returns The target.
   */
  copyRayDirectionTo(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(VR_HAND_SLOT_RAY_FORWARD).transformDirection(this.ray.matrixWorld);
  }

  /**
   * Writes the grip (palm) position in world space.
   *
   * @param target Destination.
   * @returns The target.
   */
  copyGripPositionTo(target: THREE.Vector3): THREE.Vector3 {
    return target.setFromMatrixPosition(this.grip.matrixWorld);
  }
}

/**
 * Tells whether an input source is a controller: it has a gamepad and is not a
 * bare hand (whose profiles name a hand, e.g. "generic-hand-select").
 *
 * @param source Input source, or null.
 * @returns True for a controller.
 */
export function vrHandSlotIsController(source: XRInputSource | null): boolean {
  if (!source?.gamepad) return false;
  return !(source.profiles ?? []).some((profile) => /(^|-)hand(-|$)/.test(profile));
}

/**
 * Tells whether an input source's grip reports force (Valve Index Knuckles):
 * the squeeze value is then how hard the hand squeezes, not finger curl.
 *
 * @param source Input source, or null.
 * @returns True for a force-sensing grip.
 */
export function vrHandSlotIsForceGrip(source: XRInputSource | null): boolean {
  return (source?.profiles ?? []).includes('valve-index');
}
