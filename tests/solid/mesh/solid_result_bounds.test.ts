import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { solidResultBoundsCompute } from '@/solid/mesh/solid_result_bounds.js';

/**
 * Bounds of a geometry with the given positions, from Three.js and from the
 * two-pass compute.
 *
 * @param values Flat xyz positions.
 * @returns Both bounds as number lists.
 */
function both(values: number[]): { three: number[]; ours: number[] } {
  const read = (geometry: THREE.BufferGeometry) => [
    ...geometry.boundingBox!.min.toArray(),
    ...geometry.boundingBox!.max.toArray(),
    ...geometry.boundingSphere!.center.toArray(),
    geometry.boundingSphere!.radius,
  ];
  const reference = new THREE.BufferGeometry();
  reference.setAttribute('position', new THREE.Float32BufferAttribute(values, 3));
  reference.computeBoundingSphere();
  reference.computeBoundingBox();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(values, 3));
  solidResultBoundsCompute(geometry);
  return { three: read(reference), ours: read(geometry) };
}

describe('solidResultBoundsCompute', () => {
  it('matches computeBoundingSphere and computeBoundingBox bit for bit', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5) * 2000;
    for (let round = 0; round < 20; round++) {
      const values = Array.from({ length: 3 * (1 + round * 37) }, random);
      const { three, ours } = both(values);
      expect(ours.map((value) => (Object.is(value, -0) ? '-0' : value))).toEqual(
        three.map((value) => (Object.is(value, -0) ? '-0' : value)),
      );
    }
  });

  it('matches on signed zeros, a single point and an empty geometry', () => {
    for (const values of [[-0, 0, -0, 0, -0, 0], [1.5, -2, 3], []]) {
      const { three, ours } = both(values);
      expect(ours.map(String)).toEqual(three.map(String));
    }
  });

  it('keeps the bounds objects it updates', () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 2, 3], 3));
    solidResultBoundsCompute(geometry);
    const box = geometry.boundingBox;
    const sphere = geometry.boundingSphere;
    solidResultBoundsCompute(geometry);
    expect(geometry.boundingBox).toBe(box);
    expect(geometry.boundingSphere).toBe(sphere);
  });
});
