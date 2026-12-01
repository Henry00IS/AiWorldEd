import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { playerGravityAcross, playerGravityTurnToward } from '@/player/gravity/player_gravity_turn.js';

describe('playerGravityTurnToward', () => {
  it('turns at most the given angle the shortest way', () => {
    const turn = playerGravityTurnToward(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 1),
      0.2,
      new THREE.Quaternion(),
    );
    const turned = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
    expect(turned.angleTo(new THREE.Vector3(0, 1, 0))).toBeCloseTo(0.2, 6);
    expect(turned.z).toBeGreaterThan(0);
  });

  it('reaches the target when the angle allows', () => {
    const to = new THREE.Vector3(1, 0, 0);
    const turn = playerGravityTurnToward(new THREE.Vector3(0, 1, 0), to, Math.PI, new THREE.Quaternion());
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(turn).angleTo(to)).toBeLessThan(1e-6);
  });

  it('turns opposite directions around the fallback axis', () => {
    const axis = new THREE.Vector3(1, 0, 0);
    const turn = playerGravityTurnToward(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -1, 0),
      Math.PI / 2,
      new THREE.Quaternion(),
      axis,
    );
    expect(new THREE.Vector3(1, 0, 0).applyQuaternion(turn).distanceTo(axis)).toBeLessThan(1e-6);
    expect(Math.abs(new THREE.Vector3(0, 1, 0).applyQuaternion(turn).y)).toBeLessThan(1e-6);
  });
});

describe('playerGravityAcross', () => {
  it('removes the part along the axis and normalizes', () => {
    const across = playerGravityAcross(new THREE.Vector3(1, 1, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
    expect(across.toArray()).toEqual([1, 0, 0]);
  });

  it('returns zero for a direction along the axis', () => {
    const across = playerGravityAcross(new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
    expect(across.lengthSq()).toBe(0);
  });
});
