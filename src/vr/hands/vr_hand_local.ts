import * as THREE from 'three';
import { VR_HAND_JOINT_COUNT } from './vr_hand_joints.js';
import { VrHandPose } from './vr_hand_pose.js';

/**
 * How far any joint must move in the hand's own frame before the hand's skin is
 * rebuilt (meters). Below this the drawn fingers and palm are reused and only
 * their frame moves.
 */
export const VR_HAND_LOCAL_EPSILON = 0.0005;

/**
 * A hand pose seen from the hand's own frame (the wrist joint, its axes along,
 * across and through the hand). Moving or turning the whole hand leaves it
 * unchanged, so the skin built from it can be reused and just carried by the
 * frame; only finger motion asks for a rebuild.
 */
export class VrHandLocal {
  readonly pose = new VrHandPose();
  private readonly built = new Float32Array(VR_HAND_JOINT_COUNT * 3);
  private readonly point = new THREE.Vector3();
  private hasBuilt = false;

  /**
   * Reads a world pose into the hand's frame.
   *
   * @param world World pose.
   * @param inverse Inverse of the hand's frame (world to hand).
   * @returns True when it moved past the epsilon since the last rebuild (and
   *   marks this pose as the one built).
   */
  read(world: VrHandPose, inverse: THREE.Matrix4): boolean {
    for (let joint = 0; joint < VR_HAND_JOINT_COUNT; joint++) {
      world
        .copyJointTo(joint, this.point)
        .applyMatrix4(inverse)
        .toArray(this.pose.positions, joint * 3);
    }
    this.pose.radii.set(world.radii);
    this.pose.source = world.source;
    if (this.hasBuilt && !this.hasMoved()) return false;
    this.built.set(this.pose.positions);
    this.hasBuilt = true;
    return true;
  }

  /**
   * Tells whether any joint moved past the epsilon since the last rebuild.
   *
   * @returns True when moved.
   */
  private hasMoved(): boolean {
    const positions = this.pose.positions;
    for (let index = 0; index < positions.length; index++) {
      if (Math.abs((positions[index] ?? 0) - (this.built[index] ?? 0)) > VR_HAND_LOCAL_EPSILON) return true;
    }
    return false;
  }
}
