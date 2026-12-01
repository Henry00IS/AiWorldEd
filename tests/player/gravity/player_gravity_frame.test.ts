import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlayerGravityFrame } from '@/player/gravity/player_gravity_frame.js';

/** Direction the player heads. */
const HEADING = new THREE.Vector3(0, 0, 1);

describe('PlayerGravityFrame', () => {
  it('stays the identity while the body stands upright', () => {
    const frame = new PlayerGravityFrame();
    expect(frame.easeToward(new THREE.Vector3(0, 1, 0), HEADING, 1 / 60)).toBe(0);
    expect(frame.quaternion.w).toBe(1);
    expect(frame.isUpright()).toBe(true);
  });

  it('eases onto a wall up and carries a basis onto the body up', () => {
    const frame = new PlayerGravityFrame();
    const wall = new THREE.Vector3(0, 0, -1);
    frame.easeToward(wall, HEADING, 1 / 60);
    expect(frame.getUp().angleTo(wall)).toBeGreaterThan(0.1);
    for (let step = 0; step < 120; step++) frame.easeToward(wall, HEADING, 1 / 60);
    expect(frame.getUp().angleTo(wall)).toBeLessThan(1e-3);
    const basis = frame.copyBasisFor(wall, HEADING, new THREE.Quaternion());
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(basis).angleTo(wall)).toBeLessThan(1e-6);
  });

  it('rolls over about the heading onto an opposite up, still heading the same way', () => {
    const frame = new PlayerGravityFrame();
    const ceiling = new THREE.Vector3(0, -1, 0);
    for (let step = 0; step < 120; step++) frame.easeToward(ceiling, HEADING, 1 / 60);
    expect(frame.getUp().y).toBeLessThan(-0.999);
    expect(HEADING.clone().applyQuaternion(frame.quaternion).distanceTo(HEADING)).toBeLessThan(1e-3);
  });

  it.each([45, 135, 179.7])('turns by exactly the %s degrees between the ups, keeping the heading', (degrees) => {
    const frame = new PlayerGravityFrame();
    const up = new THREE.Vector3(0, 1, 0).applyAxisAngle(HEADING, THREE.MathUtils.degToRad(degrees));
    for (let step = 0; step < 240; step++) frame.easeToward(up, HEADING, 1 / 60);
    expect(frame.getUp().angleTo(up)).toBeLessThan(THREE.MathUtils.degToRad(1.01));
    expect(frame.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(THREE.MathUtils.degToRad(degrees), 1);
    expect(HEADING.clone().applyQuaternion(frame.quaternion).distanceTo(HEADING)).toBeLessThan(1e-3);
  });

  it('hands back the yaw it gathered when it comes upright again', () => {
    const frame = new PlayerGravityFrame();
    frame.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5);
    frame.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.0005));
    frame.getUp().set(0, 1, 0).applyQuaternion(frame.quaternion);
    const handedBack = frame.easeToward(new THREE.Vector3(0, 1, 0), HEADING, 1 / 60);
    expect(handedBack).toBeCloseTo(0.5, 3);
    expect(frame.quaternion.w).toBe(1);
  });
});
