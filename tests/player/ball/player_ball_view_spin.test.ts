import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlayerBallViewSpin } from '@/player/ball/player_ball_view_spin.js';

describe('PlayerBallViewSpin', () => {
  it('starts a thrown toy as it was held, turns it with the flick and slows it in the air and hard at a bounce', () => {
    const spin = new PlayerBallViewSpin();
    const held = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.5);
    spin.start('own:1', { velocity: new THREE.Vector3(0, 20, 0), orientation: held });
    const mesh = new THREE.Object3D();
    expect(spin.apply('own:1', mesh, 0, 0)).toBe(true);
    expect(mesh.quaternion.angleTo(held)).toBeLessThan(1e-6);
    spin.apply('own:1', mesh, 0, 0.05);
    expect(mesh.quaternion.angleTo(held)).toBeCloseTo(20 * Math.exp(-0.05 / 1.5) * 0.05, 3);
    const before = mesh.quaternion.clone();
    spin.apply('own:1', mesh, 1, 0.05);
    const afterBounce = mesh.quaternion.angleTo(before);
    expect(afterBounce).toBeLessThan(0.05 * 20 * 0.5);
    expect(spin.apply('other', mesh, 0, 0.05)).toBe(false);
  });

  it('lets the toy roll again once the spin has died down, and forgets removed toys', () => {
    const spin = new PlayerBallViewSpin();
    const mesh = new THREE.Object3D();
    spin.start('own:1', { velocity: new THREE.Vector3(3, 0, 0), orientation: new THREE.Quaternion() });
    let frames = 0;
    while (spin.apply('own:1', mesh, frames, 0.1) && frames < 100) frames++;
    expect(frames).toBeLessThan(5);
    expect(spin.isSpinning('own:1')).toBe(false);
    spin.start('own:2', { velocity: new THREE.Vector3(30, 0, 0), orientation: new THREE.Quaternion() });
    spin.forget('own:2');
    expect(spin.isSpinning('own:2')).toBe(false);
  });
});
