import type * as THREE from 'three';
import { VR_HAND_JOINT_NAMES } from './vr_hand_joints.js';

/** Hand joint groups as three.js keeps them on a hand space. */
type VrHandJointGroups = Partial<Record<XRHandJoint, (THREE.Object3D & { jointRadius?: number }) | undefined>>;

/** Radius used when the browser gives none. */
const VR_HAND_TRACKED_DEFAULT_RADIUS = 0.009;

/**
 * Reads the 25 tracked joints three.js placed on a hand space this frame, in
 * that space (the tracking space: moving the rig does not move them, so they
 * can be smoothed without lagging behind locomotion).
 *
 * @param hand Hand space of the input source.
 * @param positions Receives joint x, y, z in a row.
 * @param radii Receives joint radii.
 * @returns True when every joint was tracked this frame.
 */
export function vrHandPoseTrackedLocal(hand: THREE.Object3D, positions: Float32Array, radii: Float32Array): boolean {
  const joints = (hand as THREE.Object3D & { joints?: VrHandJointGroups }).joints;
  if (!joints || !hand.visible) return false;
  for (let index = 0; index < VR_HAND_JOINT_NAMES.length; index++) {
    const name = VR_HAND_JOINT_NAMES[index];
    const joint = name ? joints[name] : undefined;
    if (!joint?.visible) return false;
    positions[index * 3] = joint.position.x;
    positions[index * 3 + 1] = joint.position.y;
    positions[index * 3 + 2] = joint.position.z;
    radii[index] = joint.jointRadius ?? VR_HAND_TRACKED_DEFAULT_RADIUS;
  }
  return true;
}
