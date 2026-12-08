import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';
import {
  AUDIO_SPACE_HIDDEN_LISTENER_SHARE,
  AUDIO_SPACE_VISIBLE_LISTENER_SHARE,
  AudioSpaceListenerShare,
} from '@/audio/space/routing/audio_space_listener_share.js';
import { AudioSpaceProbe } from '@/audio/space/audio_space_probe.js';
import { AudioSpaceRoomGrid } from '@/audio/space/grid/audio_space_room_grid.js';
import { createTestBox, createTestProbe, createTestRoom } from '../audio_space_test_scene.js';
import { createTwoRoomWorld, settleTestGrid } from '../grid/audio_space_grid_test_world.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

describe('AudioSpaceListenerShare', () => {
  const scene = new AudioSpaceRayScene();
  scene.prepare([...createTestRoom(at(-10, 0, -5), at(10, 3, 5)), createTestBox(0.5, 3, 10, at(0, 1.5, 0))]);
  const share = new AudioSpaceListenerShare();

  it('gives a sound right by the listener fully to the listener room', () => {
    expect(share.resolve(scene, at(-5, 1.5, 0), at(-4, 1.5, 1))).toBe(1);
  });

  it('splits a far sound in plain sight and keeps a hidden one mostly in its own room', () => {
    expect(share.resolve(scene, at(-9, 1.5, -4), at(-1, 1.5, 4))).toBeCloseTo(AUDIO_SPACE_VISIBLE_LISTENER_SHARE, 9);
    expect(share.resolve(scene, at(-5, 1.5, 0), at(5, 1.5, 0))).toBeCloseTo(AUDIO_SPACE_HIDDEN_LISTENER_SHARE, 9);
  });

  it('eases from the near share to the sight share with distance instead of jumping', () => {
    const shares = [2, 3, 4, 5, 6, 7].map((distance) =>
      share.resolve(scene, at(-9, 1.5, 0), at(-9 + distance, 1.5, 0)),
    );
    shares.slice(1).forEach((value, index) => expect(value).toBeLessThanOrEqual(shares[index]!));
    expect(shares[0]).toBe(1);
    expect(shares.at(-1)).toBeCloseTo(AUDIO_SPACE_VISIBLE_LISTENER_SHARE, 9);
  });

  it('is zero from the probe system before any listener exists', () => {
    expect(new AudioSpaceProbe().resolveListenerShare(at(0, 0, 0))).toBe(0);
    expect(createTestProbe([]).resolveListenerShare(at(0, 0, 0))).toBe(0);
  });

  it('shares fully inside one closed room from the room grid, and falls back to sight across rooms', () => {
    const grid = new AudioSpaceRoomGrid();
    settleTestGrid(grid, createTwoRoomWorld(false), at(3, 1.5, 3));
    const rooms = grid.getMap();
    const empty = new AudioSpaceRayScene();
    empty.prepare([]);
    expect(share.resolve(empty, at(0.5, 1.5, 0.5), at(5.5, 1.5, 5.5), rooms)).toBe(1);
    expect(share.resolve(empty, at(3, 1.5, 3), at(11, 1.5, 3), rooms)).toBeCloseTo(
      AUDIO_SPACE_VISIBLE_LISTENER_SHARE,
      9,
    );
    expect(share.resolve(empty, at(0.5, 1.5, 0.5), at(5.5, 1.5, 5.5), null)).toBeCloseTo(
      AUDIO_SPACE_VISIBLE_LISTENER_SHARE,
      9,
    );
  });
});
