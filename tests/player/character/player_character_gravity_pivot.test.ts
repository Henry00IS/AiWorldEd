import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  PlayerCharacterFrameHands,
  PlayerCharacterGravityPivot,
} from '@/player/character/player_character_gravity_pivot.js';

const WALL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);

describe('PlayerCharacterGravityPivot', () => {
  it('animates upright at frame feet and turns the pose so the frame feet land on the world feet', () => {
    const pivot = new PlayerCharacterGravityPivot();
    const feet = new THREE.Vector3(2, 3, -1);
    const frameFeet = pivot.begin(feet, WALL);
    expect(pivot.group.quaternion.equals(new THREE.Quaternion())).toBe(true);
    const child = new THREE.Object3D();
    pivot.group.add(child);
    child.position.copy(frameFeet);
    pivot.end();
    expect(child.getWorldPosition(new THREE.Vector3()).distanceTo(feet)).toBeLessThan(1e-6);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(child.getWorldQuaternion(new THREE.Quaternion()));
    expect(up.x).toBeCloseTo(-1, 6);
  });

  it('moves the frame feet by the step seen in the frame, and converts points both ways', () => {
    const pivot = new PlayerCharacterGravityPivot();
    const start = pivot.begin(new THREE.Vector3(0, 2, 0), WALL).clone();
    const next = pivot.begin(new THREE.Vector3(0, 3, 0), WALL);
    expect(
      next
        .clone()
        .sub(start)
        .toArray()
        .map((value) => Math.round(value * 1e6) / 1e6),
    ).toEqual([1, 0, 0]);
    const point = new THREE.Vector3(1, 4, 2);
    const back = pivot.toWorldPoint(pivot.toFramePoint(point, new THREE.Vector3()), new THREE.Vector3());
    expect(back.distanceTo(point)).toBeLessThan(1e-6);
  });

  it('shows world hand targets in the frame', () => {
    const pivot = new PlayerCharacterGravityPivot();
    pivot.begin(new THREE.Vector3(), WALL);
    const world = {
      copyHandTargetsTo: (left: THREE.Vector3, right: THREE.Vector3) => (left.set(0, 1, 0), right.set(0, 2, 0), true),
    };
    const hands = new PlayerCharacterFrameHands(pivot).of(world);
    const left = new THREE.Vector3();
    const right = new THREE.Vector3();
    expect(hands?.copyHandTargetsTo(left, right)).toBe(true);
    expect(left.distanceTo(pivot.toFramePoint(new THREE.Vector3(0, 1, 0), new THREE.Vector3()))).toBeLessThan(1e-6);
    expect(new PlayerCharacterFrameHands(pivot).of(null)).toBeNull();
  });
});
