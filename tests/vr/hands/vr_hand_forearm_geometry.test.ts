import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import {
  vrHandProfileResample,
  vrHandSleeveFold,
  vrHandSleeveGeometry,
  vrHandUpperSleeveGeometry,
  vrHandWristFlatten,
  vrHandWristGeometry,
} from '@/vr/hands/vr_hand_forearm_geometry.js';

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
  it('closes its palm end in a flat dome, stays slim at the joint, rounds out behind it and widens toward the elbow', () => {
    const wrist = vrHandWristGeometry();
    expect(vrHandWristFlatten(-0.5)).toBeLessThan(vrHandWristFlatten(0.5));
    expect(vrHandWristFlatten(-0.1)).toBeLessThan(0.85);
    expect(vrHandWristFlatten(0.5)).toBeGreaterThan(0.95);
    expect(radiusAt(wrist, -0.5) * 0.026).toBeLessThan(0.0125);
    expect(radiusAt(wrist, -0.5)).toBeGreaterThan(0);
    expect(radiusAt(wrist, -0.5)).toBeLessThan(radiusAt(wrist, 0.5));
    expect(radiusAt(wrist, -0.5) * 0.026).toBeLessThan(0.0225);
    const [darkest, lightest] = shadeRange(wrist);
    expect(lightest).toBe(1);
    expect(darkest).toBeLessThan(0.8);
  });

  it('rolls the sleeve hem over a darker lining and widens the cloth toward the elbow', () => {
    const sleeve = vrHandSleeveGeometry();
    expect(radiusAt(sleeve, -0.43)).toBeGreaterThan(radiusAt(sleeve, -0.36));
    expect(radiusAt(sleeve, 0.5)).toBeGreaterThan(radiusAt(sleeve, -0.35));
    const [darkest] = shadeRange(sleeve);
    expect(darkest).toBeLessThan(0.65);
    const normals = sleeve.getAttribute('normal');
    expect(Number.isFinite(normals.getX(0))).toBe(true);
  });

  it('resamples an outline into evenly spread smooth rings through its ends', () => {
    const rows = vrHandProfileResample(
      [
        [1, -0.5],
        [1.2, 0],
        [1, 0.5],
      ],
      9,
    );
    expect(rows).toHaveLength(9);
    expect(rows[0]?.[1]).toBeCloseTo(-0.5);
    expect(rows[8]?.[1]).toBeCloseTo(0.5);
    expect(rows[4]?.[0]).toBeCloseTo(1.2, 1);
  });

  it('folds the cloth behind the hem but keeps the hem itself round', () => {
    expect(Math.abs(vrHandSleeveFold(1, -0.48))).toBe(0);
    const folds = Array.from({ length: 24 }, (_, step) => vrHandSleeveFold((step / 24) * Math.PI * 2, 0));
    expect(Math.max(...folds) - Math.min(...folds)).toBeGreaterThan(0.8);
  });

  it('caps the upper sleeve at the elbow and the shoulder, widest toward the shoulder', () => {
    const upper = vrHandUpperSleeveGeometry();
    const position = upper.getAttribute('position');
    let widest = 0;
    let widestHeight = 0;
    let shoulderEnd = Infinity;
    for (let index = 0; index < position.count; index++) {
      const radius = Math.hypot(position.getX(index), position.getZ(index));
      if (radius > widest) [widest, widestHeight] = [radius, position.getY(index)];
      if (position.getY(index) > 0.49) shoulderEnd = Math.min(shoulderEnd, radius);
    }
    expect(radiusAt(upper, -0.5)).toBeLessThan(0.9);
    expect(shoulderEnd).toBeLessThan(0.1);
    expect(widest).toBeGreaterThan(1.5);
    expect(widestHeight).toBeGreaterThan(0);
    expect(upper.getAttribute('color').count).toBe(position.count);
  });
});
