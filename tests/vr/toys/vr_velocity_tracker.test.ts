import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VrVelocityTracker } from '@/vr/toys/vr_velocity_tracker.js';

describe('VrVelocityTracker', () => {
  it('measures a steady swing', () => {
    const tracker = new VrVelocityTracker();
    for (let frame = 0; frame < 20; frame++)
      tracker.push(new THREE.Vector3(frame * 0.05, 1, -frame * 0.02), frame / 90);
    const velocity = tracker.velocity(new THREE.Vector3());
    expect(velocity.x).toBeCloseTo(4.5, 3);
    expect(velocity.y).toBeCloseTo(0, 5);
    expect(velocity.z).toBeCloseTo(-1.8, 3);
  });

  it('ignores old samples and one-sample histories', () => {
    const tracker = new VrVelocityTracker();
    tracker.push(new THREE.Vector3(0, 0, 0), 0);
    expect(tracker.velocity(new THREE.Vector3()).length()).toBe(0);
    tracker.push(new THREE.Vector3(10, 0, 0), 1);
    tracker.push(new THREE.Vector3(10, 0, 0), 1.01);
    expect(tracker.velocity(new THREE.Vector3()).length()).toBeCloseTo(0);
    tracker.reset();
    expect(tracker.velocity(new THREE.Vector3()).length()).toBe(0);
  });
});
