import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SeamCornerGrid } from '@/solid/mesh/seam/seam_corner_grid.js';
import { SeamCornerSnapper } from '@/solid/mesh/seam/seam_corner_snapper.js';

/**
 * Builds a snapper over a grid holding some corners.
 *
 * @param corners Filed corners.
 * @returns Snapper.
 */
function snapperWith(corners: readonly THREE.Vector3[]): SeamCornerSnapper {
  const grid = new SeamCornerGrid();
  corners.forEach((corner, owner) => grid.addCorner(corner.x, corner.y, corner.z, owner));
  return new SeamCornerSnapper(grid);
}

describe('Seam corner snapper', () => {
  it('moves corners less than the snap distance apart onto the smaller one, whichever is asked', () => {
    const low = new THREE.Vector3(1, 2, 3);
    const high = new THREE.Vector3(1.0006, 2, 3);
    const snapper = snapperWith([high, low]);
    expect(snapper.snap(high).equals(low)).toBe(true);
    expect(snapper.snap(low)).toBe(low);
  });

  it('keeps corners farther apart than the snap distance where they are', () => {
    const left = new THREE.Vector3(0, 0, 0);
    const right = new THREE.Vector3(0.0015, 0, 0);
    const snapper = snapperWith([left, right]);
    expect(snapper.snap(right)).toBe(right);
  });

  it('follows a chain of close corners to its smallest end so every corner of it lands on one point', () => {
    const chain = [0, 0.0007, 0.0014, 0.0021].map((x) => new THREE.Vector3(x, 0, 0));
    const snapper = snapperWith(chain);
    for (const corner of chain) expect(snapper.snap(corner).equals(chain[0]!)).toBe(true);
  });

  it('leaves out an outline corner that lands on the corner before it, also across the closing edge', () => {
    const outline = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(1, 0, 1),
      new THREE.Vector3(0.0004, 0, 0.0003),
    ];
    const snapped = snapperWith(outline).snapOutline(outline);
    expect(snapped.length).toBe(3);
    expect(snapped[0]!.equals(new THREE.Vector3(0, 0, 0))).toBe(true);
  });
});
