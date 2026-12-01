import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VrHandPose } from '@/vr/hands/vr_hand_pose.js';
import { vrHandGestureFist, vrHandGesturePinch } from '@/vr/hands/vr_hand_gestures.js';
import { VR_HAND_INDEX_TIP, VR_HAND_THUMB_TIP, VR_HAND_JOINT_COUNT } from '@/vr/hands/vr_hand_joints.js';

/**
 * Builds a pose with every joint at a distance from the wrist.
 *
 * @param tipDistance Distance of every finger tip from the wrist.
 * @param pinchGap Gap between the thumb and index tips.
 * @returns Pose.
 */
function poseWith(tipDistance: number, pinchGap: number): VrHandPose {
  const pose = new VrHandPose();
  for (let joint = 0; joint < VR_HAND_JOINT_COUNT; joint++)
    pose.jointSet(joint, new THREE.Vector3(0, 0, joint === 0 ? 0 : -tipDistance), 0.01);
  pose.jointSet(VR_HAND_THUMB_TIP, new THREE.Vector3(0.05, 0, -0.1), 0.01);
  pose.jointSet(VR_HAND_INDEX_TIP, new THREE.Vector3(0.05 + pinchGap, 0, -0.1), 0.01);
  pose.source = 'tracked';
  return pose;
}

describe('hand gestures', () => {
  it('pinches with hysteresis', () => {
    expect(vrHandGesturePinch(poseWith(0.18, 0.01), false)).toBe(true);
    expect(vrHandGesturePinch(poseWith(0.18, 0.025), false)).toBe(false);
    expect(vrHandGesturePinch(poseWith(0.18, 0.025), true)).toBe(true);
    expect(vrHandGesturePinch(poseWith(0.18, 0.05), true)).toBe(false);
  });

  it('tells a fist from an open hand with hysteresis', () => {
    expect(vrHandGestureFist(poseWith(0.08, 0.05), false)).toBe(true);
    expect(vrHandGestureFist(poseWith(0.18, 0.05), false)).toBe(false);
    expect(vrHandGestureFist(poseWith(0.115, 0.05), true)).toBe(true);
    expect(vrHandGestureFist(poseWith(0.115, 0.05), false)).toBe(false);
  });
});
