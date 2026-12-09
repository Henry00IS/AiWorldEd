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

  it.each([10, 45, 90, 135, 170])('turns by exactly the %s degrees between the directions', (degrees) => {
    const from = new THREE.Vector3(0, 1, 0);
    const to = from.clone().applyAxisAngle(new THREE.Vector3(1, 2, 3).normalize(), THREE.MathUtils.degToRad(degrees));
    const turn = playerGravityTurnToward(from, to, Math.PI, new THREE.Quaternion(), new THREE.Vector3(0, 0, 1));
    expect(turn.angleTo(new THREE.Quaternion())).toBeCloseTo(from.angleTo(to), 6);
    expect(from.clone().applyQuaternion(turn).angleTo(to)).toBeLessThan(1e-6);
  });

  it('rolls all but opposite directions about the heading, the same way whichever side they lean', () => {
    const heading = new THREE.Vector3(0, 0, 1);
    const from = new THREE.Vector3(0, 1, 0);
    for (const lean of [1e-3, -1e-3]) {
      const to = new THREE.Vector3(lean, -1, 0).normalize();
      const turn = playerGravityTurnToward(from, to, Math.PI, new THREE.Quaternion(), heading);
      expect(heading.clone().applyQuaternion(turn).distanceTo(heading)).toBeLessThan(1e-6);
      expect(from.clone().applyQuaternion(turn).angleTo(to)).toBeLessThan(THREE.MathUtils.degToRad(1));
      expect(from.clone().applyQuaternion(turn).x).toBeLessThan(0);
    }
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
