import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  VR_HAND_FOREARM_LENGTH,
  VR_HAND_UPPER_ARM_LENGTH,
  VR_HAND_WRIST_BEND_MAX,
  vrHandElbow,
  vrHandForearmAxis,
  vrHandShoulder,
} from '@/vr/hands/vr_hand_forearm.js';

const head = new THREE.Vector3(0, 1.6, 0);
const level = new THREE.Quaternion();
const lookingDown = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.9);

describe('vrHandShoulder', () => {
  it('sits below and behind the eyes on the hand side, turned with the head yaw', () => {
    const right = vrHandShoulder(head, level, 'right', new THREE.Vector3());
    const left = vrHandShoulder(head, level, 'left', new THREE.Vector3());
    expect(right.y).toBeLessThan(1.42);
    expect(right.z).toBeGreaterThan(0.05);
    expect(right.x).toBeGreaterThan(0.1);
    expect(left.x).toBeLessThan(-0.1);
    const turned = vrHandShoulder(
      head,
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2),
      'right',
      new THREE.Vector3(),
    );
    expect(turned.z).toBeGreaterThan(0.1);
  });

  it('stays behind the eyes when looking down (the eyes move forward over the neck)', () => {
    const down = vrHandShoulder(head, lookingDown, 'right', new THREE.Vector3());
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(lookingDown);
    const offset = down.clone().sub(head);
    expect(down.z).toBeGreaterThan(0.1);
    expect(offset.dot(forward)).toBeLessThan(0.05);
  });
});

describe('vrHandElbow', () => {
  it('keeps both bones at their lengths with the elbow hanging down', () => {
    const shoulder = new THREE.Vector3(0.18, 1.4, 0.06);
    const wrist = new THREE.Vector3(0.2, 1.1, -0.35);
    const elbow = vrHandElbow(shoulder, wrist, new THREE.Vector3());
    expect(elbow.distanceTo(shoulder)).toBeCloseTo(VR_HAND_UPPER_ARM_LENGTH, 4);
    expect(elbow.distanceTo(wrist)).toBeCloseTo(VR_HAND_FOREARM_LENGTH, 4);
    const middle = shoulder.clone().lerp(wrist, 0.5);
    expect(elbow.y).toBeLessThan(middle.y);
  });

  it('stays straight toward a hand out of reach', () => {
    const shoulder = new THREE.Vector3(0, 1.4, 0);
    const elbow = vrHandElbow(shoulder, new THREE.Vector3(0, 1.4, -2), new THREE.Vector3());
    expect(elbow.y).toBeCloseTo(1.4, 1);
    expect(elbow.z).toBeLessThan(-0.25);
  });
});

describe('vrHandForearmAxis', () => {
  it('follows the elbow within a wrist bend', () => {
    const along = new THREE.Vector3(0, -0.2, 1).normalize();
    const wrist = new THREE.Vector3(0, 1.1, -0.35);
    const elbow = new THREE.Vector3(0, 0.95, -0.12);
    const axis = vrHandForearmAxis(along, wrist, elbow, new THREE.Vector3());
    expect(axis.angleTo(elbow.clone().sub(wrist))).toBeLessThan(1e-6);
  });

  it('clamps a hand facing away from the arm to the largest bend', () => {
    const along = new THREE.Vector3(0, 0, -1);
    const wrist = new THREE.Vector3(0, 1.1, -0.35);
    const elbow = new THREE.Vector3(0, 0.95, -0.12);
    const axis = vrHandForearmAxis(along, wrist, elbow, new THREE.Vector3());
    expect(axis.angleTo(along)).toBeCloseTo(VR_HAND_WRIST_BEND_MAX, 5);
    expect(axis.length()).toBeCloseTo(1, 6);
    expect(axis.angleTo(elbow.clone().sub(wrist))).toBeLessThan(along.angleTo(elbow.clone().sub(wrist)));
  });
});
