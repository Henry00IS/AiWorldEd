import { VR_HAND_JOINT_COUNT } from './vr_hand_joints.js';

/**
 * One Euro filter settings (Casiez et al.): the smoothing cutoff rises with
 * speed, so a still hand is calm and a fast one barely lags.
 */
export interface VrHandFilterSettings {
  /** Cutoff in Hz when still: lower is calmer and laggier. */
  minCutoff: number;
  /** Cutoff gained per meter per second of speed. */
  beta: number;
  /** Cutoff of the speed estimate in Hz. */
  derivativeCutoff: number;
  /**
   * Speed below which a joint counts as still (meters per second): tracking
   * noise alone reads as this much speed, and must not open the filter.
   */
  speedFloor: number;
}

/**
 * Settings for the joints features read (pinch, poke, grab): light smoothing so
 * a pinch lands within a frame or two.
 */
export const VR_HAND_FILTER_INPUT: Readonly<VrHandFilterSettings> = {
  minCutoff: 4,
  beta: 40,
  derivativeCutoff: 1,
  speedFloor: 0,
};

/**
 * Settings for the drawn hand: calm at rest (so the skin rebuild can skip most
 * frames), still quick when the hand moves.
 */
export const VR_HAND_FILTER_DISPLAY: Readonly<VrHandFilterSettings> = {
  minCutoff: 0.8,
  beta: 12,
  derivativeCutoff: 1,
  speedFloor: 0.2,
};

/**
 * Smoothing factor of a first-order low-pass at a cutoff for a time step.
 *
 * @param cutoff Cutoff in Hz.
 * @param seconds Time step.
 * @returns Factor from 0 to 1.
 */
export function vrHandFilterAlpha(cutoff: number, seconds: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / seconds);
}

/**
 * A One Euro filter over every joint coordinate of a hand, kept in flat arrays
 * (nothing allocated per frame). Its speed term uses the joint's whole speed,
 * so all three axes of a joint smooth alike.
 */
export class VrHandFilter {
  private readonly value = new Float32Array(VR_HAND_JOINT_COUNT * 3);
  private readonly speed = new Float32Array(VR_HAND_JOINT_COUNT);
  private isPrimed = false;

  /**
   * Creates a filter.
   *
   * @param settings Smoothing settings.
   */
  constructor(private readonly settings: Readonly<VrHandFilterSettings>) {}

  /**
   * Filters one frame of joint positions.
   *
   * @param input Raw positions (joint x, y, z in a row).
   * @param output Receives the filtered positions (may be the input).
   * @param seconds Time since the last frame.
   */
  filter(input: Float32Array, output: Float32Array, seconds: number): void {
    if (!this.isPrimed || !(seconds > 0)) return this.prime(input, output);
    const speedAlpha = vrHandFilterAlpha(this.settings.derivativeCutoff, seconds);
    for (let joint = 0; joint < VR_HAND_JOINT_COUNT; joint++) this.jointFilter(input, joint, seconds, speedAlpha);
    output.set(this.value);
  }

  /** Forgets the past (tracking lost, or the hand switched source). */
  reset(): void {
    this.isPrimed = false;
  }

  /**
   * Starts from a frame as is.
   *
   * @param input Raw positions.
   * @param output Receives them.
   */
  private prime(input: Float32Array, output: Float32Array): void {
    this.value.set(input);
    this.speed.fill(0);
    this.isPrimed = true;
    output.set(input);
  }

  /**
   * Filters one joint.
   *
   * @param input Raw positions.
   * @param joint Joint.
   * @param seconds Time step.
   * @param speedAlpha Smoothing factor of the speed estimate.
   */
  private jointFilter(input: Float32Array, joint: number, seconds: number, speedAlpha: number): void {
    const at = joint * 3;
    const dx = (input[at] ?? 0) - (this.value[at] ?? 0);
    const dy = (input[at + 1] ?? 0) - (this.value[at + 1] ?? 0);
    const dz = (input[at + 2] ?? 0) - (this.value[at + 2] ?? 0);
    const rawSpeed = Math.sqrt(dx * dx + dy * dy + dz * dz) / seconds;
    const speed = (this.speed[joint] ?? 0) + speedAlpha * (rawSpeed - (this.speed[joint] ?? 0));
    this.speed[joint] = speed;
    const moving = Math.max(0, speed - this.settings.speedFloor);
    const alpha = vrHandFilterAlpha(this.settings.minCutoff + this.settings.beta * moving, seconds);
    this.value[at] = (this.value[at] ?? 0) + alpha * dx;
    this.value[at + 1] = (this.value[at + 1] ?? 0) + alpha * dy;
    this.value[at + 2] = (this.value[at + 2] ?? 0) + alpha * dz;
  }
}
