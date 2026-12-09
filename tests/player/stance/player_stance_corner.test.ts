import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlayerStanceCorner } from '@/player/stance/player_stance_corner.js';

/**
 * Runs a whole turn.
 *
 * @param corner Started turn.
 * @returns Feet halfway through the turn, and the facing at its end.
 */
function halfway(corner: PlayerStanceCorner): { feet: THREE.Vector3; facing: THREE.Vector3 } {
  const feet = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const path: THREE.Vector3[] = [];
  while (corner.isTurning()) {
    corner.step(1 / 60, feet, facing);
    path.push(feet.clone());
  }
  return { feet: path[Math.floor(path.length / 2)] ?? feet, facing };
}

describe('PlayerStanceCorner', () => {
  it('swings around the outside of an outside corner and ends facing the new wall', () => {
    const corner = new PlayerStanceCorner();
    corner.start(
      {
        feet: new THREE.Vector3(-3.6, 1.55, 1.61),
        normal: new THREE.Vector3(0, 0, -1),
        wall: new THREE.Vector3(-3.6, 2, 2),
      },
      {
        feet: new THREE.Vector3(-4.39, 1.55, 2.35),
        normal: new THREE.Vector3(-1, 0, 0),
        wall: new THREE.Vector3(-4, 2, 2.35),
      },
    );
    const { feet, facing } = halfway(corner);
    expect(feet.x < -4 || feet.z < 2).toBe(true);
    expect(feet.distanceTo(new THREE.Vector3(-4, 1.55, 2))).toBeGreaterThan(0.39);
    expect(facing.x).toBeCloseTo(1, 5);
  });

  it('swings through the open quarter of an inside corner', () => {
    const corner = new PlayerStanceCorner();
    corner.start(
      {
        feet: new THREE.Vector3(-2.7, 1.55, 1.61),
        normal: new THREE.Vector3(0, 0, -1),
        wall: new THREE.Vector3(-2.7, 2, 2),
      },
      {
        feet: new THREE.Vector3(-2.61, 1.55, 1.61),
        normal: new THREE.Vector3(1, 0, 0),
        wall: new THREE.Vector3(-3, 2, 1.61),
      },
    );
    const { feet, facing } = halfway(corner);
    expect(feet.x).toBeGreaterThan(-3);
    expect(feet.z).toBeLessThan(2);
    expect(facing.x).toBeCloseTo(-1, 5);
  });
});
