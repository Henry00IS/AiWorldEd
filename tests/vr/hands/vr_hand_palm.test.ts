import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { VrHandPalm, vrHandCatmullRom, vrHandPalmRimHalf } from '@/vr/hands/vr_hand_palm.js';
import { VrHandPose } from '@/vr/hands/vr_hand_pose.js';
import { VrHandPoseProcedural } from '@/vr/hands/vr_hand_pose_procedural.js';
import { vrInputValuesIdle } from '@/vr/input/vr_input_hand.js';

/**
 * Builds a settled open hand.
 *
 * @param handedness Hand.
 * @returns Pose.
 */
function poseOpen(handedness: 'left' | 'right'): VrHandPose {
  const builder = new VrHandPoseProcedural();
  const pose = new VrHandPose();
  for (let frame = 0; frame < 30; frame++)
    builder.build(handedness, vrInputValuesIdle(), new THREE.Matrix4(), 1 / 60, pose);
  return pose;
}

describe('VrHandPalm', () => {
  it.each(['left', 'right'] as const)('Builds a finite outward-facing shell for the %s hand', (handedness) => {
    const palm = new VrHandPalm(new THREE.MeshBasicMaterial());
    palm.update(poseOpen(handedness));
    const geometry = palm.mesh.geometry;
    geometry.computeBoundingBox();
    const size = geometry.boundingBox?.getSize(new THREE.Vector3()) ?? new THREE.Vector3();
    expect(size.length()).toBeGreaterThan(0.05);
    expect(size.length()).toBeLessThan(0.25);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count * 3; i++) expect(Number.isFinite(position.array[i])).toBe(true);
    const index = geometry.getIndex()?.array ?? [];
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let volume = 0;
    for (let i = 0; i < index.length; i += 3) {
      a.fromBufferAttribute(position, index[i] ?? 0);
      b.fromBufferAttribute(position, index[i + 1] ?? 0);
      c.fromBufferAttribute(position, index[i + 2] ?? 0);
      volume += a.dot(b.cross(c)) / 6;
    }
    expect(volume).toBeGreaterThan(0);
    palm.dispose();
  });
});

describe('vrHandPalmRimHalf', () => {
  it('makes the heel thicker than the knuckle rim', () => {
    const rim = vrHandPalmRimHalf(3);
    expect(vrHandPalmRimHalf(0)).toBeGreaterThan(rim);
    expect(vrHandPalmRimHalf(9)).toBeGreaterThan(vrHandPalmRimHalf(0));
  });
  it('rounds its edge: each face starts just inside an edge ring that runs through the rim', () => {
    const palm = new VrHandPalm(new THREE.MeshBasicMaterial());
    palm.update(poseOpen('right'));
    const position = palm.mesh.geometry.getAttribute('position');
    const rimCount = (position.count - 2) / 9;
    const edge = new THREE.Vector3().fromBufferAttribute(position, 3);
    const back = new THREE.Vector3().fromBufferAttribute(position, rimCount + 3);
    const front = new THREE.Vector3().fromBufferAttribute(position, 5 * rimCount + 3);
    const middle = back.clone().add(front).multiplyScalar(0.5);
    expect(edge.distanceTo(middle)).toBeGreaterThan(0.0015);
    expect(edge.distanceTo(back)).toBeLessThan(0.012);
    expect(back.distanceTo(front)).toBeGreaterThan(0.01);
  });
});

describe('vrHandCatmullRom', () => {
  it('runs a smooth segment from its start to its end point', () => {
    const [a, b, c, d] = [-1, 0, 1, 2].map((x) => new THREE.Vector3(x, x * x * 0.1, 0));
    const point = new THREE.Vector3();
    expect(vrHandCatmullRom(a ?? point, b ?? point, c ?? point, d ?? point, 0, point).x).toBeCloseTo(0);
    expect(vrHandCatmullRom(a ?? point, b ?? point, c ?? point, d ?? point, 1, point).x).toBeCloseTo(1);
    expect(vrHandCatmullRom(a ?? point, b ?? point, c ?? point, d ?? point, 0.5, point).x).toBeCloseTo(0.5);
  });
});
