import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  utilsEdgesGeometryCached,
  utilsEdgesPositionsCached,
  utilsEdgesPositionsSeed,
} from '@/utils/utils_edges_positions_cache.js';

describe('utilsEdgesPositionsCached', () => {
  it('matches EdgesGeometry and builds once per geometry and crease angle', () => {
    const geometry = new THREE.BoxGeometry(1, 2, 3);
    const fine = utilsEdgesPositionsCached(geometry, 1);
    expect(Array.from(fine)).toEqual(Array.from(new THREE.EdgesGeometry(geometry, 1).getAttribute('position').array));
    expect(utilsEdgesPositionsCached(geometry, 1)).toBe(fine);
    expect(utilsEdgesPositionsCached(geometry, 20)).not.toBe(fine);
  });

  it('rebuilds after the positions are edited or replaced', () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const before = utilsEdgesPositionsCached(geometry, 1);
    geometry.translate(2, 0, 0);
    const moved = utilsEdgesPositionsCached(geometry, 1);
    expect(moved).not.toBe(before);
    expect(moved[0]).toBeCloseTo((before[0] ?? 0) + 2);
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').array), 3),
    );
    expect(utilsEdgesPositionsCached(geometry, 1)).not.toBe(moved);
  });

  it('serves seeded edges until the geometry changes', () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const seeded = new Float32Array([0, 0, 0, 1, 1, 1]);
    utilsEdgesPositionsSeed(geometry, 1, seeded);
    const edges = utilsEdgesGeometryCached(geometry, 1);
    expect(edges.getAttribute('position').array).toBe(seeded);
    edges.dispose();
    expect(utilsEdgesPositionsCached(geometry, 1)).toBe(seeded);
    geometry.getAttribute('position').needsUpdate = true;
    expect(utilsEdgesPositionsCached(geometry, 1)).not.toBe(seeded);
  });
});
