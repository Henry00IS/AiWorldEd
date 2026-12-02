import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VR_ANGULAR_VELOCITY_MAX, VrAngularVelocityTracker } from '@/vr/toys/vr_angular_velocity_tracker.js';

/**
 * Feeds a steady turn about an axis.
 *
 * @param tracker Tracker.
 * @param axis Unit axis.
 * @param rate Radians per second.
 * @param frames Frame count at 90 Hz.
 */
function turn(tracker: VrAngularVelocityTracker, axis: THREE.Vector3, rate: number, frames: number): void {
  for (let frame = 0; frame < frames; frame++)
    tracker.push(new THREE.Quaternion().setFromAxisAngle(axis, (rate * frame) / 90), frame / 90);
}

describe('VrAngularVelocityTracker', () => {
  it('measures a steady wrist turn in world axes, either way round', () => {
    const tracker = new VrAngularVelocityTracker();
    turn(tracker, new THREE.Vector3(0, 1, 0), 10, 20);
    const velocity = tracker.velocity(new THREE.Vector3());
    expect(velocity.y).toBeCloseTo(10, 2);
    expect(Math.hypot(velocity.x, velocity.z)).toBeLessThan(1e-6);
    tracker.reset();
    turn(tracker, new THREE.Vector3(1, 0, 0), -7, 20);
    expect(tracker.velocity(new THREE.Vector3()).x).toBeCloseTo(-7, 2);
  });

  it('caps glitch-fast turns, stays still without a turn and ignores repeated timestamps', () => {
    const tracker = new VrAngularVelocityTracker();
    turn(tracker, new THREE.Vector3(0, 0, 1), 200, 20);
    expect(tracker.velocity(new THREE.Vector3()).length()).toBeLessThanOrEqual(VR_ANGULAR_VELOCITY_MAX + 1e-6);
    tracker.reset();
    const still = new THREE.Quaternion();
    tracker.push(still, 0);
    tracker.push(still, 0);
    tracker.push(still, 1 / 90);
    expect(tracker.velocity(new THREE.Vector3()).length()).toBe(0);
  });
});

describe('VrAngularVelocityTracker peak', () => {
  it('keeps the flick for a moment after the wrist stops, then lets it go', () => {
    const tracker = new VrAngularVelocityTracker();
    turn(tracker, new THREE.Vector3(0, 1, 0), 10, 10);
    const stopped = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (10 * 9) / 90);
    tracker.push(stopped, 10 / 90);
    expect(tracker.velocity(new THREE.Vector3()).y).toBeCloseTo(10, 1);
    for (let frame = 11; frame < 40; frame++) tracker.push(stopped, frame / 90);
    expect(tracker.velocity(new THREE.Vector3()).y).toBeLessThan(0.5);
  });
});
