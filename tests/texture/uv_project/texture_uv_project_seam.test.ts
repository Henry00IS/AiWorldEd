import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  textureUvProjectCylinderPoint,
  textureUvProjectSpherePoint,
} from '@/texture/uv_project/texture_uv_project_radial.js';
import {
  textureUvProjectOnAxis,
  textureUvProjectPeriod,
  textureUvProjectSeamCorners,
  textureUvProjectSeamFace,
} from '@/texture/uv_project/texture_uv_project_seam.js';

const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const ORIGIN = new THREE.Vector3();

/**
 * U span of a face.
 *
 * @param uvs Corner UVs.
 * @returns Greatest U minus least U.
 */
function spanU(uvs: readonly [number, number][]): number {
  const us = uvs.map(([u]) => u);
  return Math.max(...us) - Math.min(...us);
}

/**
 * Projects corners with the sphere mapping.
 *
 * @param corners Face corners.
 * @param size Metres of one repeat.
 * @param radius Reference radius.
 * @param axis Unit axis.
 * @param center A point on the axis.
 * @returns Raw corner UVs.
 */
function rawSphere(
  corners: readonly THREE.Vector3[],
  size = 1,
  radius = 1,
  axis = AXIS_Y,
  center = ORIGIN,
): [number, number][] {
  return corners.map((corner) => textureUvProjectSpherePoint(corner, axis, center, size, radius));
}

describe('texture UV project period and axis', () => {
  it('is two pi times radius over size', () => {
    expect(textureUvProjectPeriod(2, 1)).toBeCloseTo(Math.PI, 12);
    expect(textureUvProjectPeriod(1, 2)).toBeCloseTo(4 * Math.PI, 12);
  });

  it('is 0 when the period would not be a finite positive number', () => {
    expect(textureUvProjectPeriod(0, 1)).toBe(0);
    expect(textureUvProjectPeriod(-1, 1)).toBe(0);
    expect(textureUvProjectPeriod(1, 0)).toBe(0);
    expect(textureUvProjectPeriod(Infinity, 1)).toBe(0);
    expect(textureUvProjectPeriod(1, Infinity)).toBe(0);
  });

  it('treats a point on the axis as on the axis, and a point off it as not', () => {
    expect(textureUvProjectOnAxis(new THREE.Vector3(0, 4, 0), AXIS_Y, ORIGIN)).toBe(true);
    expect(textureUvProjectOnAxis(new THREE.Vector3(0.2, 0, 0), AXIS_Y, new THREE.Vector3(0.2, 1, 0))).toBe(true);
    expect(textureUvProjectOnAxis(new THREE.Vector3(1, 0, 0), AXIS_Y, ORIGIN)).toBe(false);
    expect(textureUvProjectOnAxis(new THREE.Vector3(0, 1, 0), AXIS_X, ORIGIN)).toBe(false);
  });
});

describe('texture UV project seam face', () => {
  const period = 6;

  it('leaves a triangle that does not cross the wrap unchanged', () => {
    const uvs: [number, number][] = [
      [1, 0.2],
      [1.4, 0.2],
      [1.2, 0.5],
    ];
    expect(textureUvProjectSeamFace(uvs, period, [false, false, false])).toEqual(uvs);
  });

  it('leaves a quad that does not cross the wrap unchanged', () => {
    const uvs: [number, number][] = [
      [0.1, 0],
      [0.4, 0],
      [0.4, 1],
      [0.1, 1],
    ];
    expect(textureUvProjectSeamFace(uvs, period, [false, false, false, false])).toEqual(uvs);
  });

  it('shifts a triangle across the wrap by one period so its U is continuous', () => {
    const uvs: [number, number][] = [
      [2.9, 0.4],
      [-2.9, 0.4],
      [2.8, 0.7],
    ];
    const out = textureUvProjectSeamFace(uvs, period, [false, false, false]);
    expect(out.map(([, v]) => v)).toEqual(uvs.map(([, v]) => v));
    expect(spanU(out)).toBeLessThan(period * 0.5);
    expect(spanU(out)).toBeCloseTo(0.3, 12);
    expect(out[1]![0]).toBeCloseTo(-2.9 + period, 12);
    expect(out[0]![0]).toBeCloseTo(2.9, 12);
  });

  it('shifts a quad across the wrap by one period so its U is continuous', () => {
    const uvs: [number, number][] = [
      [2.9, 0],
      [-2.9, 0],
      [-2.8, 1],
      [2.8, 1],
    ];
    const out = textureUvProjectSeamFace(uvs, period, [false, false, false, false]);
    expect(spanU(out)).toBeLessThan(period * 0.5);
    expect(spanU(out)).toBeCloseTo(0.4, 12);
    expect(out[1]![0]).toBeCloseTo(-2.9 + period, 12);
    expect(out[2]![0]).toBeCloseTo(-2.8 + period, 12);
  });

  it('gives a point on the axis the average U of the other corners', () => {
    const uvs: [number, number][] = [
      [0, 0],
      [1.2, 0.4],
      [1.6, 0.4],
    ];
    const out = textureUvProjectSeamFace(uvs, period, [true, false, false]);
    expect(out[0]![0]).toBeCloseTo(1.4, 12);
    expect(out[0]![1]).toBe(0);
    expect(out[1]).toEqual(uvs[1]);
    expect(out[2]).toEqual(uvs[2]);
  });

  it('gives a pole on a seam face the average U of the unwrapped corners', () => {
    const uvs: [number, number][] = [
      [0, 0],
      [2.9, 0.4],
      [-2.9, 0.4],
    ];
    const out = textureUvProjectSeamFace(uvs, period, [true, false, false]);
    expect(out[1]![0]).toBeCloseTo(2.9, 12);
    expect(out[2]![0]).toBeCloseTo(3.1, 12);
    expect(out[0]![0]).toBeCloseTo(3.0, 12);
    expect(spanU(out)).toBeLessThan(period * 0.5);
  });

  it('gives every point on the axis the same average, including a quad with two', () => {
    const uvs: [number, number][] = [
      [0, 0],
      [2, 0.5],
      [4, 0.5],
      [0, 1],
    ];
    const out = textureUvProjectSeamFace(uvs, period, [true, false, false, true]);
    expect(out[0]![0]).toBeCloseTo(3, 12);
    expect(out[3]![0]).toBeCloseTo(3, 12);
    expect(out[1]).toEqual(uvs[1]);
    expect(out[2]).toEqual(uvs[2]);
  });

  it('sets U to 0 when every corner is on the axis, and keeps V, all finite', () => {
    const uvs: [number, number][] = [
      [4, 0.2],
      [5, 0.4],
      [6, 0.6],
    ];
    const out = textureUvProjectSeamFace(uvs, period, [true, true, true]);
    expect(out).toEqual([
      [0, 0.2],
      [0, 0.4],
      [0, 0.6],
    ]);
    expect(out.flat().every(Number.isFinite)).toBe(true);
  });

  it('replaces non-finite U and V with 0, and never returns NaN or Infinity', () => {
    const uvs: [number, number][] = [
      [Number.NaN, Infinity],
      [1, 0.5],
      [1.5, -Infinity],
    ];
    const out = textureUvProjectSeamFace(uvs, period, [false, false, false]);
    expect(out.flat().every(Number.isFinite)).toBe(true);
    expect(out[0]).toEqual([0, 0]);
    expect(out[2]![1]).toBe(0);
  });

  it('does not shift and stays finite when the period is 0', () => {
    const uvs: [number, number][] = [
      [2.9, 0],
      [-2.9, 1],
    ];
    const out = textureUvProjectSeamFace(uvs, 0, [false, false]);
    expect(out).toEqual(uvs);
    expect(out.flat().every(Number.isFinite)).toBe(true);
  });

  it('leaves a face that spans exactly half a turn unshifted', () => {
    const uvs: [number, number][] = [
      [0, 0],
      [3, 0],
      [1.5, 1],
    ];
    const out = textureUvProjectSeamFace(uvs, 6, [false, false, false]);
    expect(out).toEqual(uvs);
  });
});

describe('texture UV project seam corners', () => {
  /**
   * Four corners of a unit square on X = -1, which straddles the default
   * upright wrap.
   *
   * @returns Corners in order.
   */
  function backQuad(): THREE.Vector3[] {
    return [
      new THREE.Vector3(-1, 0, 0.2),
      new THREE.Vector3(-1, 0, -0.2),
      new THREE.Vector3(-1, 1, -0.2),
      new THREE.Vector3(-1, 1, 0.2),
    ];
  }

  /**
   * Three corners in front of the axis, away from the wrap.
   *
   * @returns Corners in order.
   */
  function frontTriangle(): THREE.Vector3[] {
    return [new THREE.Vector3(1, 0, 0.2), new THREE.Vector3(1, 0, -0.2), new THREE.Vector3(1, 1, 0)];
  }

  it('leaves a front triangle identical to the raw sphere mapping', () => {
    const corners = frontTriangle();
    const period = textureUvProjectPeriod(1, 1);
    const out = textureUvProjectSeamCorners(corners, (point) => rawSphere([point])[0]!, period, AXIS_Y, ORIGIN);
    const raw = rawSphere(corners);
    expect(out).toHaveLength(3);
    for (const [index, uv] of out.entries()) {
      expect(uv[0]).toBeCloseTo(raw[index]![0], 12);
      expect(uv[1]).toBeCloseTo(raw[index]![1], 12);
    }
  });

  it('makes a back quad continuous for both sphere and cylinder mappings', () => {
    const corners = backQuad();
    const period = textureUvProjectPeriod(1, 1);
    for (const project of [
      (point: THREE.Vector3) => textureUvProjectSpherePoint(point, AXIS_Y, ORIGIN, 1, 1),
      (point: THREE.Vector3) => textureUvProjectCylinderPoint(point, AXIS_Y, ORIGIN, 1, 1),
    ]) {
      const raw = corners.map(project);
      const out = textureUvProjectSeamCorners(corners, project, period, AXIS_Y, ORIGIN);
      expect(spanU(raw)).toBeGreaterThan(period * 0.5);
      expect(spanU(out)).toBeLessThan(period * 0.5);
      expect(out.flat().every(Number.isFinite)).toBe(true);
      expect(out.map(([, v]) => v)).toEqual(raw.map(([, v]) => v));
    }
  });

  it('gives the pole of a sphere triangle the average U of the other corners', () => {
    const corners = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.2, 0.8, 0.1), new THREE.Vector3(-0.2, 0.8, 0.1)];
    const period = textureUvProjectPeriod(1, 1);
    const out = textureUvProjectSeamCorners(
      corners,
      (point) => textureUvProjectSpherePoint(point, AXIS_Y, ORIGIN, 1, 1),
      period,
      AXIS_Y,
      ORIGIN,
    );
    expect(textureUvProjectOnAxis(corners[0]!, AXIS_Y, ORIGIN)).toBe(true);
    expect(out[0]![0]).toBeCloseTo((out[1]![0] + out[2]![0]) / 2, 12);
    expect(out.flat().every(Number.isFinite)).toBe(true);
  });

  it('respects an off-centre center and a sideways axis', () => {
    const center = new THREE.Vector3(0.5, 0, 0);
    const corners = [new THREE.Vector3(0.5, 0, 0), new THREE.Vector3(0.5, 0.2, 1), new THREE.Vector3(0.5, -0.2, 1)];
    const period = textureUvProjectPeriod(2, 1);
    const project = (point: THREE.Vector3) => textureUvProjectCylinderPoint(point, AXIS_X, center, 2, 1);
    const out = textureUvProjectSeamCorners(corners, project, period, AXIS_X, center);
    expect(textureUvProjectOnAxis(corners[0]!, AXIS_X, center)).toBe(true);
    expect(out[0]![0]).toBeCloseTo((out[1]![0] + out[2]![0]) / 2, 12);
    expect(spanU(out)).toBeLessThan(period * 0.5);
    expect(out.flat().every(Number.isFinite)).toBe(true);
  });
});
