import * as THREE from 'three';
import { VR_HAND_JOINT_NAMES } from './vr_hand_joints.js';
import type { VrHandPose } from './vr_hand_pose.js';

/** Hand joint groups as three.js keeps them on a hand space. */
type VrHandJointGroups = Partial<Record<XRHandJoint, (THREE.Object3D & { jointRadius?: number }) | undefined>>;

/** Radius used when the browser gives none. */
const VR_HAND_TRACKED_DEFAULT_RADIUS = 0.009;

/**
 * Reads a hand pose from finger tracking: the 25 joints three.js placed on the
 * hand space this frame. The rig's world matrices must be current.
 *
 * @param hand Hand space of the input source.
 * @param target Pose to write.
 * @param scratch Reused vector.
 * @returns True when every joint was tracked this frame.
 */
export function vrHandPoseTrackedRead(hand: THREE.Object3D, target: VrHandPose, scratch: THREE.Vector3): boolean {
  const joints = (hand as THREE.Object3D & { joints?: VrHandJointGroups }).joints;
  if (!joints || !hand.visible) return false;
  for (let index = 0; index < VR_HAND_JOINT_NAMES.length; index++) {
    const name = VR_HAND_JOINT_NAMES[index];
    const joint = name ? joints[name] : undefined;
    if (!joint?.visible) return false;
    scratch.setFromMatrixPosition(joint.matrixWorld);
    target.jointSet(index, scratch, joint.jointRadius ?? VR_HAND_TRACKED_DEFAULT_RADIUS);
  }
  target.source = 'tracked';
  return true;
}
