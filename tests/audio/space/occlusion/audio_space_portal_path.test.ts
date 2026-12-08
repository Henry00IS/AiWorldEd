import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AudioSpaceRoomMap } from '@/audio/space/grid/audio_space_room_map.js';
import { AudioSpacePortalPathfinder } from '@/audio/space/occlusion/audio_space_portal_path.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/**
 * Builds a room map with rooms 1-2-3 in a row and a long detour 1-4-3.
 *
 * @returns Map with portals only.
 */
function createMap(): AudioSpaceRoomMap {
  const map = new AudioSpaceRoomMap(1);
  map.portals = [
    { roomA: 1, roomB: 2, center: at(5, 1, 0), area: 2 },
    { roomA: 2, roomB: 3, center: at(10, 1, 0), area: 2 },
    { roomA: 1, roomB: 4, center: at(0, 1, 20), area: 2 },
    { roomA: 3, roomB: 4, center: at(15, 1, 20), area: 2 },
  ];
  return map;
}

describe('AudioSpacePortalPathfinder', () => {
  it('finds the shortest chain of openings in order from the sound to the listener', () => {
    const route = new AudioSpacePortalPathfinder().find(createMap(), at(14, 1, 0), 3, at(1, 1, 0), 1);
    expect(route?.portals.map((portal) => portal.center.x)).toEqual([10, 5]);
    expect(route?.length).toBeCloseTo(13, 9);
  });

  it('returns null without a connection and reuses its buffers for a smaller map', () => {
    const finder = new AudioSpacePortalPathfinder();
    expect(finder.find(createMap(), at(0, 0, 0), 1, at(0, 0, 0), 9)).toBeNull();
    const small = new AudioSpaceRoomMap(1);
    small.portals = [{ roomA: 1, roomB: 2, center: at(2, 0, 0), area: 1 }];
    expect(finder.find(small, at(0, 0, 0), 1, at(4, 0, 0), 2)?.portals).toHaveLength(1);
  });
});
