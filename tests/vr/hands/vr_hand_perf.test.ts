import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { VrHandFingers } from '@/vr/hands/vr_hand_fingers.js';
import { VR_HAND_LOCAL_EPSILON, VrHandLocal } from '@/vr/hands/vr_hand_local.js';
import { vrHandNormalsCompute } from '@/vr/hands/vr_hand_normals.js';
import { VrHandPose } from '@/vr/hands/vr_hand_pose.js';
import { VrHandPoseProcedural } from '@/vr/hands/vr_hand_pose_procedural.js';
import { vrHandMatrixNear } from '@/vr/hands/vr_hand_wrist_skin.js';
import { vrInputValuesIdle } from '@/vr/input/vr_input_hand.js';

/**
 * Builds a settled right hand.
 *
 * @returns Pose.
 */
function poseBuilt(): VrHandPose {
  const builder = new VrHandPoseProcedural();
  const pose = new VrHandPose();
  for (let frame = 0; frame < 30; frame++)
    builder.build('right', vrInputValuesIdle(), new THREE.Matrix4(), 1 / 60, pose);
  return pose;
}

/**
 * Moves every joint of a pose by a world matrix.
 *
 * @param pose Pose (changed).
 * @param matrix Matrix.
 */
function poseMoved(pose: VrHandPose, matrix: THREE.Matrix4): void {
  const point = new THREE.Vector3();
  for (let index = 0; index < pose.positions.length; index += 3) {
    point.fromArray(pose.positions, index).applyMatrix4(matrix).toArray(pose.positions, index);
  }
}

describe('vr hand local frame', () => {
  it('rebuilds only when a joint moves inside the hand frame', () => {
    const local = new VrHandLocal();
    const pose = poseBuilt();
    const frame = new THREE.Matrix4().makeTranslation(0.1, 1.2, -0.3);
    expect(local.read(pose, frame.clone().invert())).toBe(true);
    expect(local.read(pose, frame.clone().invert())).toBe(false);
    const turn = new THREE.Matrix4().makeRotationY(0.7).setPosition(0.4, 0, 0);
    poseMoved(pose, turn);
    expect(local.read(pose, turn.clone().multiply(frame).invert())).toBe(false);
    pose.positions[20] = (pose.positions[20] ?? 0) + VR_HAND_LOCAL_EPSILON * 4;
    expect(local.read(pose, turn.clone().multiply(frame).invert())).toBe(true);
  });

  it('tells near matrices from far ones', () => {
    const a = new THREE.Matrix4();
    expect(vrHandMatrixNear(a, new THREE.Matrix4().makeTranslation(0.001, 0, 0))).toBe(true);
    expect(vrHandMatrixNear(a, new THREE.Matrix4().makeRotationX(0.3))).toBe(false);
  });
});

describe('vr hand normals', () => {
  it('matches three computeVertexNormals on an indexed mesh', () => {
    const ours = new THREE.SphereGeometry(1, 12, 8);
    const theirs = ours.clone();
    ours.getAttribute('normal').array.fill(0);
    vrHandNormalsCompute(ours);
    theirs.computeVertexNormals();
    const a = ours.getAttribute('normal').array;
    const b = theirs.getAttribute('normal').array;
    for (let index = 0; index < a.length; index++) expect(a[index]).toBeCloseTo(b[index] ?? 0, 4);
  });

  it('writes unit outward analytic finger normals', () => {
    const fingers = new VrHandFingers(
      'right',
      new THREE.MeshBasicMaterial(),
      new THREE.MeshBasicMaterial(),
      new THREE.Color(0xd9a385),
    );
    fingers.update(poseBuilt());
    const analytic = fingers.skin.geometry.getAttribute('normal');
    const computed = fingers.skin.geometry.clone();
    computed.computeVertexNormals();
    const reference = computed.getAttribute('normal');
    let agree = 0;
    for (let index = 0; index < analytic.count; index++) {
      const n = new THREE.Vector3().fromBufferAttribute(analytic, index);
      expect(n.length()).toBeCloseTo(1, 3);
      if (n.dot(new THREE.Vector3().fromBufferAttribute(reference, index)) > 0.7) agree++;
    }
    expect(agree / analytic.count).toBeGreaterThan(0.9);
  });
});
