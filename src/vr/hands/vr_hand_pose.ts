import * as THREE from 'three';
import { VR_HAND_JOINT_COUNT, VR_HAND_WRIST } from './vr_hand_joints.js';

/** Where a hand pose came from. */
export type VrHandPoseSource = 'none' | 'tracked' | 'procedural';

/**
 * One hand's 25 joints in world space, from finger tracking or built from the
 * controller's buttons. Kept in flat reused arrays (no per-frame objects).
 */
export class VrHandPose {
  readonly positions = new Float32Array(VR_HAND_JOINT_COUNT * 3);
  readonly radii = new Float32Array(VR_HAND_JOINT_COUNT);
  source: VrHandPoseSource = 'none';
  private readonly scratchA = new THREE.Vector3();
  private readonly scratchB = new THREE.Vector3();

  /**
   * Tells whether the pose holds joints this frame.
   *
   * @returns True when tracked or built.
   */
  isValid(): boolean {
    return this.source !== 'none';
  }

  /**
   * Copies a joint's position.
   *
   * @param joint Joint index.
   * @param target Destination.
   * @returns The target.
   */
  copyJointTo(joint: number, target: THREE.Vector3): THREE.Vector3 {
    return target.fromArray(this.positions, joint * 3);
  }

  /**
   * Writes a joint.
   *
   * @param joint Joint index.
   * @param position World position.
   * @param radius Joint radius in meters.
   */
  jointSet(joint: number, position: THREE.Vector3, radius: number): void {
    position.toArray(this.positions, joint * 3);
    this.radii[joint] = radius;
  }

  /**
   * Distance between two joints.
   *
   * @param a First joint.
   * @param b Second joint.
   * @returns Meters.
   */
  jointDistance(a: number, b: number): number {
    return this.copyJointTo(a, this.scratchA).distanceTo(this.copyJointTo(b, this.scratchB));
  }

  /**
   * Copies the wrist position.
   *
   * @param target Destination.
   * @returns The target.
   */
  copyWristTo(target: THREE.Vector3): THREE.Vector3 {
    return this.copyJointTo(VR_HAND_WRIST, target);
  }

  /** Marks the pose empty (hand lost). */
  clear(): void {
    this.source = 'none';
  }
}

/**
 * Moves a point by an affine matrix straight into a float array (no vectors,
 * nothing allocated): the hot path for joints read every frame.
 *
 * @param m Matrix elements (column-major, affine).
 * @param x Point x.
 * @param y Point y.
 * @param z Point z.
 * @param out Destination array.
 * @param offset Index of x in the destination.
 */
export function vrHandAffineWrite(
  m: ArrayLike<number>,
  x: number,
  y: number,
  z: number,
  out: Float32Array | Float64Array,
  offset: number,
): void {
  out[offset] = (m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0);
  out[offset + 1] = (m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0);
  out[offset + 2] = (m[2] ?? 0) * x + (m[6] ?? 0) * y + (m[10] ?? 0) * z + (m[14] ?? 0);
}

/**
 * Transforms a point read from an array by an affine matrix (the same as
 * {@link vrHandAffineWrite}, but taking only arrays and indices so hot loops
 * pass no loose numbers that the engine would have to box).
 *
 * @param m Matrix elements (column-major, affine).
 * @param input Source array.
 * @param inOffset Index of x in the source.
 * @param out Destination array.
 * @param outOffset Index of x in the destination.
 */
export function vrHandAffineApply(
  m: ArrayLike<number>,
  input: ArrayLike<number>,
  inOffset: number,
  out: Float32Array | Float64Array,
  outOffset: number,
): void {
  const x = input[inOffset] ?? 0;
  const y = input[inOffset + 1] ?? 0;
  const z = input[inOffset + 2] ?? 0;
  out[outOffset] = (m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0);
  out[outOffset + 1] = (m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0);
  out[outOffset + 2] = (m[2] ?? 0) * x + (m[6] ?? 0) * y + (m[10] ?? 0) * z + (m[14] ?? 0);
}

/**
 * Transforms many points by an affine matrix.
 *
 * @param m Matrix elements (column-major, affine).
 * @param input Source points, three numbers each.
 * @param out Destination points.
 * @param count Number of points.
 */
export function vrHandAffineBatch(m: ArrayLike<number>, input: Float64Array, out: Float64Array, count: number): void {
  for (let index = 0; index < count; index++) vrHandAffineApply(m, input, index * 3, out, index * 3);
}
