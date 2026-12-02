import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { VR_HAND_FINGER_CHAINS, VrHandFingers, vrHandChainRadius } from '@/vr/hands/vr_hand_fingers.js';
import { VrHandPose } from '@/vr/hands/vr_hand_pose.js';
import { VrHandPoseProcedural } from '@/vr/hands/vr_hand_pose_procedural.js';
import { vrInputValuesIdle } from '@/vr/input/vr_input_hand.js';

/**
 * Builds a settled hand.
 *
 * @param handedness Hand.
 * @param trigger Trigger value (curls the index finger).
 * @returns Pose.
 */
function poseBuilt(handedness: 'left' | 'right', trigger: number): VrHandPose {
  const builder = new VrHandPoseProcedural();
  const pose = new VrHandPose();
  for (let frame = 0; frame < 30; frame++)
    builder.build(handedness, { ...vrInputValuesIdle(), trigger }, new THREE.Matrix4(), 1 / 60, pose);
  return pose;
}

/**
 * Signed volume of a closed-ish mesh (positive when it faces outward).
 *
 * @param geometry Geometry.
 * @returns Volume.
 */
function signedVolume(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex()?.array ?? [];
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(position, index[i] ?? 0);
    b.fromBufferAttribute(position, index[i + 1] ?? 0);
    c.fromBufferAttribute(position, index[i + 2] ?? 0);
    volume += a.dot(b.cross(c)) / 6;
  }
  return volume;
}

describe('VrHandFingers', () => {
  it.each(['left', 'right'] as const)('Builds finite outward finger tubes for the %s hand', (handedness) => {
    const skin = new THREE.Color(0xd9a385);
    const fingers = new VrHandFingers(handedness, new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial(), skin);
    for (const trigger of [0, 1]) {
      fingers.update(poseBuilt(handedness, trigger));
      const position = fingers.skin.geometry.getAttribute('position');
      for (let i = 0; i < position.count * 3; i++) expect(Number.isFinite(position.array[i])).toBe(true);
      expect(signedVolume(fingers.skin.geometry)).toBeGreaterThan(0);
    }
    fingers.dispose();
  });

  it('Lights only the chosen fingertip', () => {
    const skin = new THREE.Color(0xd9a385);
    const fingers = new VrHandFingers('right', new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial(), skin);
    fingers.tipColor(1, new THREE.Color(0xff8800));
    const colors = fingers.skin.geometry.getAttribute('color');
    const lit = (vertex: number): boolean => colors.getX(vertex) === 1;
    const perChain = colors.count / 5;
    expect(lit(perChain * 2 - 1)).toBe(true);
    expect(lit(perChain - 1)).toBe(false);
    expect(lit(perChain)).toBe(false);
    fingers.dispose();
  });
});

describe('VrHandFingers nails', () => {
  it('ends each nail before the rounded fingertip so it never stands off the skin', () => {
    const pose = poseBuilt('right', 0);
    const fingers = new VrHandFingers(
      'right',
      new THREE.MeshBasicMaterial(),
      new THREE.MeshBasicMaterial(),
      new THREE.Color(),
    );
    fingers.update(pose);
    const [distal, tip] = [pose.copyJointTo(8, new THREE.Vector3()), pose.copyJointTo(9, new THREE.Vector3())];
    const axis = tip.clone().sub(distal).normalize();
    const nails = fingers.nails.geometry.getAttribute('position');
    const point = new THREE.Vector3();
    for (let vertex = 12; vertex < 24; vertex++) {
      expect(point.fromBufferAttribute(nails, vertex).sub(tip).dot(axis)).toBeLessThan(0);
    }
    fingers.dispose();
  });
});

describe('vrHandChainRadius', () => {
  it("gives the thumb's root the thumb base's radius instead of the wrist's", () => {
    const pose = new VrHandPose();
    pose.jointSet(0, new THREE.Vector3(), 0.03);
    pose.jointSet(1, new THREE.Vector3(), 0.012);
    pose.jointSet(5, new THREE.Vector3(), 0.011);
    const [thumb, index] = VR_HAND_FINGER_CHAINS;
    expect(vrHandChainRadius(pose, thumb ?? [], 0)).toBeCloseTo(0.012);
    expect(vrHandChainRadius(pose, index ?? [], 0)).toBeCloseTo(0.011);
  });
});
