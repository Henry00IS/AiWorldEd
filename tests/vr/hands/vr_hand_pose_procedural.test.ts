import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VrHandPose } from '@/vr/hands/vr_hand_pose.js';
import { VrHandPoseProcedural, vrHandCurlTarget } from '@/vr/hands/vr_hand_pose_procedural.js';
import { vrInputValuesIdle } from '@/vr/input/vr_input_hand.js';
import { VR_HAND_INDEX_TIP, VR_HAND_JOINT_COUNT, VR_HAND_WRIST } from '@/vr/hands/vr_hand_joints.js';

/**
 * Builds a hand pose after settling the curls.
 *
 * @param handedness Hand.
 * @param trigger Trigger value.
 * @param grip Grip matrix.
 * @returns Pose.
 */
function poseSettled(handedness: 'left' | 'right', trigger: number, grip = new THREE.Matrix4()): VrHandPose {
  const builder = new VrHandPoseProcedural();
  const pose = new VrHandPose();
  for (let frame = 0; frame < 60; frame++)
    builder.build(handedness, { ...vrInputValuesIdle(), trigger }, grip, 1 / 60, pose);
  return pose;
}

describe('VrHandPoseProcedural', () => {
  it('writes all 25 joints with radii and finite positions', () => {
    const pose = poseSettled('right', 0);
    expect(pose.source).toBe('procedural');
    for (let joint = 0; joint < VR_HAND_JOINT_COUNT; joint++) {
      expect(pose.radii[joint]).toBeGreaterThan(0);
      expect(Number.isFinite(pose.positions[joint * 3])).toBe(true);
    }
  });

  it('curls the index finger toward the palm when the trigger is pulled', () => {
    const open = poseSettled('right', 0);
    const pulled = poseSettled('right', 1);
    const tipOpen = open.copyJointTo(VR_HAND_INDEX_TIP, new THREE.Vector3());
    const tipPulled = pulled.copyJointTo(VR_HAND_INDEX_TIP, new THREE.Vector3());
    expect(tipOpen.z).toBeLessThan(tipPulled.z);
    expect(pulled.jointDistance(VR_HAND_INDEX_TIP, VR_HAND_WRIST)).toBeLessThan(
      open.jointDistance(VR_HAND_INDEX_TIP, VR_HAND_WRIST),
    );
  });

  it('mirrors the left hand and follows the grip transform', () => {
    const right = poseSettled('right', 0.5);
    const left = poseSettled('left', 0.5);
    const tipRight = right.copyJointTo(VR_HAND_INDEX_TIP, new THREE.Vector3());
    const tipLeft = left.copyJointTo(VR_HAND_INDEX_TIP, new THREE.Vector3());
    expect(tipLeft.x).toBeCloseTo(-tipRight.x);
    const moved = poseSettled('right', 0.5, new THREE.Matrix4().makeTranslation(1, 2, 3));
    expect(moved.copyJointTo(VR_HAND_INDEX_TIP, new THREE.Vector3()).x).toBeCloseTo(tipRight.x + 1);
  });

  it('maps buttons to finger curls', () => {
    const values = { ...vrInputValuesIdle(), trigger: 0.9, squeeze: 0.4, thumbTouching: true };
    expect(vrHandCurlTarget(values, 0)).toBe(1);
    expect(vrHandCurlTarget(values, 1)).toBe(0.9);
    expect(vrHandCurlTarget(values, 3)).toBe(0.4);
  });
});
