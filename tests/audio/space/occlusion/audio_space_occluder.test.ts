import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AUDIO_OCCLUSION_OPEN_CUTOFF_HZ } from '@/audio/spatial/audio_occlusion_chain.js';
import { AudioSpaceOccluder, createAudioSpaceOcclusion } from '@/audio/space/occlusion/audio_space_occluder.js';
import type { AudioSpaceOcclusion } from '@/audio/space/occlusion/audio_space_occluder.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import {
  addTestBrush,
  createTestSolidWorld,
  createTwoRoomWorld,
  prepareTestAcousticWorld,
  type TestAcousticWorld,
  type TestSolidWorld,
} from '../grid/audio_space_grid_test_world.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const listenerInA = at(1, 1.5, 0.75);
const sourceInB = at(11.5, 1.5, 0.75);

/**
 * Resolves one occlusion in a prepared world.
 *
 * @param world Prepared world.
 * @param listener Listener position.
 * @param source Sound position.
 * @returns Occlusion.
 */
function occlude(world: TestAcousticWorld, listener: THREE.Vector3, source: THREE.Vector3): AudioSpaceOcclusion {
  return new AudioSpaceOccluder().resolve(
    world.scene,
    world.grid.getMap(),
    listener,
    source,
    createAudioSpaceOcclusion(),
  );
}

/**
 * Two rooms joined by a 1 x 1 window at z 2.5..3.5, height 1..2.
 *
 * @returns Test world.
 */
function createWindowWorld(): TestSolidWorld {
  const solid = createTwoRoomWorld(false);
  addTestBrush(solid, at(5.9, 1, 2.5), at(6.6, 2, 3.5));
  return solid;
}

describe('AudioSpaceOccluder', () => {
  const doorWorld = prepareTestAcousticWorld(createTwoRoomWorld(true), listenerInA);
  const wallWorld = prepareTestAcousticWorld(createTwoRoomWorld(false), listenerInA);

  it('leaves a sound in sight untouched', () => {
    const result = occlude(doorWorld, listenerInA, at(4, 1.5, 4));
    expect(result.gain).toBe(1);
    expect(result.cutoffHz).toBe(AUDIO_OCCLUSION_OPEN_CUTOFF_HZ);
    expect(result.apparentPosition.distanceTo(at(4, 1.5, 4))).toBeLessThan(1e-9);
  });

  it('lets only a muffled leak through a thin wall when no opening exists', () => {
    const result = occlude(wallWorld, listenerInA, sourceInB);
    expect(result.gain).toBeGreaterThan(0.05);
    expect(result.gain).toBeLessThan(0.3);
    expect(result.cutoffHz).toBeLessThan(1000);
    expect(result.apparentPosition.distanceTo(sourceInB)).toBeLessThan(1e-9);
  });

  it('plays a sound behind a wall from the door, louder and brighter than the leak', () => {
    const wall = occlude(wallWorld, listenerInA, sourceInB);
    const door = occlude(doorWorld, listenerInA, sourceInB);
    expect(door.gain).toBeGreaterThan(wall.gain);
    expect(door.cutoffHz).toBeGreaterThan(wall.cutoffHz * 2);
    expect(door.apparentPosition.x).toBeGreaterThan(5);
    expect(door.apparentPosition.x).toBeLessThan(7.5);
    expect(door.apparentPosition.z).toBeGreaterThan(1.5);
  });

  it('passes less through a small window than through a door', () => {
    const window = prepareTestAcousticWorld(createWindowWorld(), listenerInA);
    const throughWindow = occlude(window, listenerInA, sourceInB);
    const throughDoor = occlude(doorWorld, listenerInA, sourceInB);
    expect(window.grid.getMap()?.portals).toHaveLength(1);
    expect(throughWindow.gain).toBeLessThan(throughDoor.gain);
    expect(throughWindow.apparentPosition.x).toBeGreaterThan(5);
  });

  it('keeps a sound behind a pillar in the same room bright, and a sealed thick chamber nearly silent', () => {
    const solid = createTestSolidWorld();
    addTestBrush(solid, at(0, 0, 0), at(14, 5, 14));
    addTestBrush(solid, at(6, 0, 6), at(8, 5, 8), SolidOperation.Additive);
    addTestBrush(solid, at(2, 0, 10), at(8, 5, 13), SolidOperation.Additive);
    addTestBrush(solid, at(3, 0.5, 11), at(4.5, 2, 12));
    const world = prepareTestAcousticWorld(solid, at(3, 1.5, 3));
    const pillar = occlude(world, at(4, 1.5, 4), at(10, 1.5, 10));
    expect(pillar.cutoffHz).toBeGreaterThan(3000);
    expect(pillar.gain).toBeGreaterThan(0.6);
    const chamber = occlude(world, at(3.6, 1.1, 8), at(3.6, 1.1, 11.6));
    expect(chamber.gain).toBeLessThan(0.1);
    expect(chamber.cutoffHz).toBeLessThan(1000);
  });

  it('gives the same answer every time and from any occluder, with finite numbers', () => {
    const first = occlude(doorWorld, listenerInA, sourceInB);
    const second = occlude(doorWorld, listenerInA, sourceInB);
    expect(second.gain).toBe(first.gain);
    expect(second.cutoffHz).toBe(first.cutoffHz);
    expect(second.apparentPosition.equals(first.apparentPosition)).toBe(true);
    for (const value of [first.gain, first.cutoffHz, first.apparentPosition.x])
      expect(Number.isFinite(value)).toBe(true);
  });
});
