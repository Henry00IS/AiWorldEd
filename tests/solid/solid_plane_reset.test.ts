import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SolidPlane } from '@/solid/brush/solid_plane.js';

/** Reusing a plane object must give exactly the plane the constructor builds. */
describe('SolidPlane.reset', () => {
  it('matches a freshly constructed plane bit for bit', () => {
    const reused = new SolidPlane(new THREE.Vector3(0, 0, 1), 5);
    const samples: [THREE.Vector3, number][] = [
      [new THREE.Vector3(0.3, -0.7, 0.2), -1.25],
      [new THREE.Vector3(1e-13, 0, 0), 3],
      [new THREE.Vector3(-4, 2, 9), 0],
    ];
    for (const [normal, offset] of samples) {
      const fresh = new SolidPlane(normal, offset);
      reused.reset(normal, offset);
      expect(Object.is(reused.offset, fresh.offset)).toBe(true);
      expect(reused.normal.toArray()).toEqual(fresh.normal.toArray());
    }
  });

  it('copies the normal instead of keeping the argument', () => {
    const plane = new SolidPlane(new THREE.Vector3(1, 0, 0), 0);
    const normal = new THREE.Vector3(0, 2, 0);
    plane.reset(normal, 2);
    normal.set(9, 9, 9);
    expect(plane.normal.toArray()).toEqual([0, 1, 0]);
    expect(plane.offset).toBe(1);
  });
});
