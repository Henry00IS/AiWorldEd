import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlayerGravityFrame } from '@/player/gravity/player_gravity_frame.js';

describe('PlayerGravityFrame', () => {
  it('stays the identity while the body stands upright', () => {
    const frame = new PlayerGravityFrame();
    expect(frame.easeToward(new THREE.Vector3(0, 1, 0), 1 / 60)).toBe(0);
    expect(frame.quaternion.w).toBe(1);
    expect(frame.isUpright()).toBe(true);
  });

  it('eases onto a wall up and carries a basis onto the body up', () => {
    const frame = new PlayerGravityFrame();
    const wall = new THREE.Vector3(0, 0, -1);
    frame.easeToward(wall, 1 / 60);
    expect(frame.getUp().angleTo(wall)).toBeGreaterThan(0.1);
    for (let step = 0; step < 120; step++) frame.easeToward(wall, 1 / 60);
    expect(frame.getUp().angleTo(wall)).toBeLessThan(1e-3);
    const basis = frame.copyBasisFor(wall, new THREE.Quaternion());
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(basis).angleTo(wall)).toBeLessThan(1e-6);
  });

  it('flips head over heels onto an opposite up', () => {
    const frame = new PlayerGravityFrame();
    const ceiling = new THREE.Vector3(0, -1, 0);
    for (let step = 0; step < 120; step++) frame.easeToward(ceiling, 1 / 60);
    expect(frame.getUp().y).toBeLessThan(-0.999);
  });

  it('hands back the yaw it gathered when it comes upright again', () => {
    const frame = new PlayerGravityFrame();
    frame.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5);
    frame.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.0005));
    frame.getUp().set(0, 1, 0).applyQuaternion(frame.quaternion);
    const handedBack = frame.easeToward(new THREE.Vector3(0, 1, 0), 1 / 60);
    expect(handedBack).toBeCloseTo(0.5, 3);
    expect(frame.quaternion.w).toBe(1);
  });
});
