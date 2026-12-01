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
