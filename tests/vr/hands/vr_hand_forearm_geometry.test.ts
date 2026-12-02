import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { vrHandSleeveFold, vrHandSleeveGeometry, vrHandWristGeometry } from '@/vr/hands/vr_hand_forearm_geometry.js';

/**
 * Returns the largest radius of the vertices near a height.
 *
 * @param geometry Turned geometry.
 * @param height Height along the unit length.
 * @returns Radius.
 */
function radiusAt(geometry: THREE.BufferGeometry, height: number): number {
  const position = geometry.getAttribute('position');
  let radius = 0;
  for (let index = 0; index < position.count; index++)
    if (Math.abs(position.getY(index) - height) < 0.02)
      radius = Math.max(radius, Math.hypot(position.getX(index), position.getZ(index)));
  return radius;
}

/**
 * Returns the shade (red channel) range of a geometry's vertex colors.
 *
 * @param geometry Geometry.
 * @returns Darkest and lightest.
 */
function shadeRange(geometry: THREE.BufferGeometry): [number, number] {
  const color = geometry.getAttribute('color');
  let low = 1;
  let high = 0;
  for (let index = 0; index < color.count; index++) {
    low = Math.min(low, color.getX(index));
    high = Math.max(high, color.getX(index));
  }
  return [low, high];
}

describe('VR forearm geometry', () => {
  it('narrows the wrist just behind the joint between the heel of the hand and the forearm', () => {
    const wrist = vrHandWristGeometry();
    expect(radiusAt(wrist, -0.08)).toBeLessThan(radiusAt(wrist, -0.5));
    expect(radiusAt(wrist, -0.08)).toBeLessThan(radiusAt(wrist, 0.5));
    const [darkest, lightest] = shadeRange(wrist);
    expect(lightest).toBe(1);
    expect(darkest).toBeLessThan(0.8);
  });

  it('rolls the sleeve hem over a darker lining and widens the cloth toward the elbow', () => {
    const sleeve = vrHandSleeveGeometry();
    expect(radiusAt(sleeve, -0.43)).toBeLessThan(radiusAt(sleeve, -0.41));
    expect(radiusAt(sleeve, 0.5)).toBeGreaterThan(radiusAt(sleeve, -0.35));
    const [darkest] = shadeRange(sleeve);
    expect(darkest).toBeLessThan(0.65);
    const normals = sleeve.getAttribute('normal');
    expect(Number.isFinite(normals.getX(0))).toBe(true);
  });

  it('folds the cloth behind the hem but keeps the hem itself round', () => {
    expect(Math.abs(vrHandSleeveFold(1, -0.48))).toBe(0);
    const folds = Array.from({ length: 24 }, (_, step) => vrHandSleeveFold((step / 24) * Math.PI * 2, 0));
    expect(Math.max(...folds) - Math.min(...folds)).toBeGreaterThan(0.8);
  });
});
