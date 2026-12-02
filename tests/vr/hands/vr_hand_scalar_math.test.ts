import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { vrHandAffineApply, vrHandAffineBatch, vrHandAffineWrite } from '@/vr/hands/vr_hand_pose.js';
import { vrHandBasisWrite, vrHandVectorNormalize } from '@/vr/hands/vr_hand_view.js';
import { vrHandThumbStep } from '@/vr/hands/vr_hand_pose_procedural.js';
import {
  vrHandWristBendWeight,
  vrHandWristBendWeights,
  vrHandWristBlend,
  vrHandWristSum,
} from '@/vr/hands/vr_hand_wrist_skin.js';

describe('vrHandAffineApply and vrHandAffineBatch', () => {
  it('match vrHandAffineWrite', () => {
    const m = new THREE.Matrix4().makeRotationY(0.7).setPosition(1, 2, 3).elements;
    const input = new Float64Array([0.1, -0.2, 0.3, 4, 5, 6]);
    const expected = new Float64Array(6);
    vrHandAffineWrite(m, 0.1, -0.2, 0.3, expected, 0);
    vrHandAffineWrite(m, 4, 5, 6, expected, 3);
    const single = new Float64Array(3);
    vrHandAffineApply(m, input, 3, single, 0);
    const batch = new Float64Array(6);
    vrHandAffineBatch(m, input, batch, 2);
    expect(Array.from(single)).toEqual(Array.from(expected.subarray(3)));
    expect(Array.from(batch)).toEqual(Array.from(expected));
  });
});

describe('vrHandWristBlend', () => {
  it('blends two points and keeps the reference distance', () => {
    const first = new Float64Array([1, 0, 0]);
    vrHandWristBlend(first, new Float64Array([0, 1, 0]), new Float64Array([0.5]), new Float64Array([0, 2, 0]), 1);
    expect(first[0]).toBeCloseTo(Math.SQRT2);
    expect(first[1]).toBeCloseTo(Math.SQRT2);
    expect(first[2]).toBeCloseTo(0);
  });

  it('leaves a point at the origin there', () => {
    const first = new Float64Array(3);
    vrHandWristBlend(first, new Float64Array(3), new Float64Array([0.5]), new Float64Array([1, 0, 0]), 1);
    expect(Array.from(first)).toEqual([0, 0, 0]);
  });
});

describe('vrHandWristSum', () => {
  it('adds both spots and the origin', () => {
    const out = new Float32Array(3);
    vrHandWristSum(
      out,
      new Float64Array([1, 2, 3]),
      new Float64Array([0.5, 0.5, 0.5]),
      new THREE.Vector3(10, 0, -1),
      1,
    );
    expect(Array.from(out)).toEqual([11.5, 2.5, 2.5]);
  });
});

describe('vrHandThumbStep', () => {
  it('moves the cursor by the bone length', () => {
    const cursor = new Float64Array(3);
    vrHandThumbStep(cursor, new Float32Array([0.6, 0, 0, 0, 0]), 2);
    expect(Math.hypot(cursor[0] ?? 0, cursor[1] ?? 0, cursor[2] ?? 0)).toBeCloseTo(0.032, 6);
  });

  it('matches the resting direction turned around +Y', () => {
    const cursor = new Float64Array(3);
    vrHandThumbStep(cursor, new Float32Array([1, 0, 0, 0, 0]), 1);
    const expected = new THREE.Vector3(-0.62, 0.2, -0.76)
      .normalize()
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.25)
      .multiplyScalar(0.036);
    expect(cursor[0]).toBeCloseTo(expected.x, 6);
    expect(cursor[1]).toBeCloseTo(expected.y, 6);
    expect(cursor[2]).toBeCloseTo(expected.z, 6);
  });
});

describe('vrHandWristBendWeights', () => {
  it('matches vrHandWristBendWeight', () => {
    const heights = [-0.02, 0, 0.005, 0.01, 0.02, 0.03, 0.08];
    const axis = new Float64Array(heights.flatMap((height) => [0, height, 0]));
    const weights = new Float64Array(heights.length);
    vrHandWristBendWeights(axis, weights, heights.length);
    heights.forEach((height, index) => expect(weights[index]).toBeCloseTo(vrHandWristBendWeight(height), 12));
  });
});

describe('vrHandVectorNormalize and vrHandBasisWrite', () => {
  it('match normalize and makeBasis', () => {
    const vector = new THREE.Vector3(3, -4, 12);
    vrHandVectorNormalize(vector);
    expect(vector.distanceTo(new THREE.Vector3(3, -4, 12).normalize())).toBeLessThan(1e-12);
    const zero = new THREE.Vector3();
    vrHandVectorNormalize(zero);
    expect(zero.length()).toBe(0);
    const x = new THREE.Vector3(0, 0, 1);
    const y = new THREE.Vector3(1, 0, 0);
    const z = new THREE.Vector3(0, 1, 0);
    const matrix = new THREE.Matrix4().makeTranslation(1, 2, 3);
    vrHandBasisWrite(matrix, x, y, z);
    expect(matrix.elements).toEqual(new THREE.Matrix4().makeBasis(x, y, z).elements);
  });
});
