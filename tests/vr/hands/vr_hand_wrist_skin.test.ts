import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { vrHandWristGeometry } from '@/vr/hands/vr_hand_forearm_geometry.js';
import { VrHandWristSkin, vrHandWristBendWeight, type VrHandWristFrame } from '@/vr/hands/vr_hand_wrist_skin.js';

/**
 * Builds a wrist frame with the forearm turned from the hand about +X.
 *
 * @param bend Bend angle (radians).
 * @returns Frame.
 */
function frameBent(bend: number): VrHandWristFrame {
  return {
    origin: new THREE.Vector3(1, 2, 3),
    hand: new THREE.Matrix4(),
    forearm: new THREE.Matrix4().makeRotationX(bend),
    offset: 0.004,
    size: new THREE.Vector3(0.026, 0.048, 0.018),
  };
}

/**
 * Returns the farthest distance of a geometry's vertices from a point.
 *
 * @param geometry Geometry.
 * @param point Point.
 * @returns Distance.
 */
function reach(geometry: THREE.BufferGeometry, point: THREE.Vector3): number {
  const position = geometry.getAttribute('position');
  let far = 0;
  for (let index = 0; index < position.count; index++)
    far = Math.max(far, point.distanceTo(new THREE.Vector3().fromBufferAttribute(position, index)));
  return far;
}

describe('vrHandWristBendWeight', () => {
  it('keeps the palm end in the hand and the far end in the forearm', () => {
    expect(vrHandWristBendWeight(-0.01)).toBe(0);
    expect(vrHandWristBendWeight(0.05)).toBe(1);
    expect(vrHandWristBendWeight(0.015)).toBeGreaterThan(0);
  });
});

describe('VrHandWristSkin', () => {
  it('places the straight wrist around the joint in world space', () => {
    const geometry = vrHandWristGeometry();
    const frame = frameBent(0);
    new VrHandWristSkin(geometry).update(frame);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox ?? new THREE.Box3();
    expect(box.min.y).toBeCloseTo(2 + 0.004 - 0.024, 3);
    expect(box.max.y).toBeCloseTo(2 + 0.004 + 0.024, 3);
  });

  it('bends without pinching: the far end keeps its distance from the joint', () => {
    const straight = vrHandWristGeometry();
    const bent = vrHandWristGeometry();
    new VrHandWristSkin(straight).update(frameBent(0));
    new VrHandWristSkin(bent).update(frameBent(Math.PI / 3));
    const origin = new THREE.Vector3(1, 2, 3);
    expect(reach(bent, origin)).toBeCloseTo(reach(straight, origin), 3);
    bent.computeBoundingBox();
    expect(bent.boundingBox?.max.z ?? 0).toBeGreaterThan(3.02);
  });
});
