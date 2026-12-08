import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AUDIO_ROOM_CHARACTER_VOID } from '@/audio/space/audio_room_character.js';
import { AudioSpaceRoomEstimator } from '@/audio/space/sampling/audio_space_room_estimator.js';
import { AudioSpaceSampleWindow } from '@/audio/space/sampling/audio_space_sample_window.js';
import { AudioSpaceSphereDirections } from '@/audio/space/sampling/audio_space_sphere_directions.js';
import {
  createTestBox,
  createTestRoom,
  expectFiniteCharacter,
  relativeDifference,
  settleSamplerAt,
} from '../audio_space_test_scene.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

describe('AudioSpaceRoomEstimator', () => {
  it('returns open air for an empty window or an empty world', () => {
    const estimate = new AudioSpaceRoomEstimator().estimate(
      new AudioSpaceSampleWindow(),
      new AudioSpaceSphereDirections(),
    );
    expect(estimate.character).toBe(AUDIO_ROOM_CHARACTER_VOID);
    expect(settleSamplerAt([], at(0, 1.6, 0)).character).toBe(AUDIO_ROOM_CHARACTER_VOID);
  });

  it('measures a closed 10 × 4 × 10 room close to its true volume and mean free path', () => {
    const estimate = settleSamplerAt(createTestRoom(at(-5, 0, -5), at(5, 4, 5)), at(0, 2, 0));
    expect(relativeDifference(estimate.acoustics.volume, 400)).toBeLessThan(0.1);
    expect(relativeDifference(estimate.acoustics.meanFreePath, (4 * 400) / 360)).toBeLessThan(0.1);
    expect(estimate.openness).toBe(0);
    expectFiniteCharacter(estimate.character);
  });

  it('hears a pillared hallway the same wherever the sound stands between the pillars', () => {
    const meshes = createTestRoom(at(-1.5, 0, -20), at(1.5, 3, 20));
    for (let z = -18; z <= 18; z += 3) {
      meshes.push(createTestBox(0.6, 3, 0.6, at(-1.2, 1.5, z)), createTestBox(0.6, 3, 0.6, at(1.2, 1.5, z)));
    }
    const estimates = [0, 0.5, 1, 1.5, 2, 2.5, 3].map((z) => settleSamplerAt(meshes, at(0, 1.6, z)));
    const spread = (read: (estimate: (typeof estimates)[number]) => number): number =>
      relativeDifference(Math.max(...estimates.map(read)), Math.min(...estimates.map(read)));
    expect(spread((estimate) => estimate.acoustics.meanFreePath)).toBeLessThan(0.12);
    expect(spread((estimate) => estimate.character.tailDelayScale)).toBeLessThan(0.12);
    expect(spread((estimate) => estimate.character.wetGain)).toBeLessThan(0.12);
  });

  it('keeps a big hall sounding big right next to its wall and in its corner', () => {
    const hall = createTestRoom(at(-15, 0, -15), at(15, 10, 15));
    const center = settleSamplerAt(hall, at(0, 1.6, 0));
    const wall = settleSamplerAt(hall, at(14.5, 1.6, 0));
    const corner = settleSamplerAt(hall, at(14.5, 1.6, 14.5));
    expect(relativeDifference(center.acoustics.volume, wall.acoustics.volume)).toBeLessThan(0.15);
    expect(relativeDifference(center.acoustics.volume, corner.acoustics.volume)).toBeLessThan(0.15);
    expect(Math.abs(center.character.wetGain - corner.character.wetGain)).toBeLessThan(0.02);
  });

  it('lets a sound in a small niche hear the hall it opens onto', () => {
    const meshes = createTestRoom(at(-15, 0, -15), at(15, 10, 15)).filter((_, index) => index !== 5);
    meshes.push(createTestBox(13, 10.5, 0.5, at(-8.5, 5, 15.25)), createTestBox(16, 10.5, 0.5, at(8, 5, 15.25)));
    meshes.push(createTestBox(1.2, 7.5, 0.5, at(-1.4, 6.5, 15.25)));
    meshes.push(...createTestRoom(at(-2, 0, 15.5), at(-0.8, 2.5, 16.5)).filter((_, index) => index !== 4));
    const inNiche = settleSamplerAt(meshes, at(-1.4, 1, 16.2));
    const closedNiche = settleSamplerAt(createTestRoom(at(-2, 0, 15.5), at(-0.8, 2.5, 16.5)), at(-1.4, 1, 16.2));
    expect(inNiche.character.wetGain).toBeGreaterThan(closedNiche.character.wetGain + 0.05);
    expect(inNiche.acoustics.estimatedRt60Seconds).toBeGreaterThan(closedNiche.acoustics.estimatedRt60Seconds * 4);
  });

  it('lets bounces find the rest of the room around a corner through a doorway', () => {
    const closed = createTestRoom(at(-10, 0, -5), at(10, 3, 5));
    const withDoor = [...closed, createTestBox(0.5, 3, 8, at(0, 1.5, -1))];
    closed.push(createTestBox(0.5, 3, 10, at(0, 1.5, 0)));
    const throughDoor = settleSamplerAt(withDoor, at(-5, 1.5, -3));
    const sealed = settleSamplerAt(closed, at(-5, 1.5, -3));
    expect(throughDoor.acoustics.meanFreePath).toBeGreaterThan(sealed.acoustics.meanFreePath);
    expect(throughDoor.acoustics.estimatedRt60Seconds).toBeGreaterThan(sealed.acoustics.estimatedRt60Seconds);
  });

  it('treats bare ground as open air and a courtyard as partly enclosed', () => {
    const ground = settleSamplerAt([createTestBox(200, 1, 200, at(0, -0.5, 0))], at(0, 1, 0));
    expect(ground.character.wetGain).toBeCloseTo(AUDIO_ROOM_CHARACTER_VOID.wetGain, 6);
    const courtyard = settleSamplerAt(
      createTestRoom(at(-5, 0, -5), at(5, 4, 5)).filter((_, i) => i !== 3),
      at(0, 1.6, 0),
    );
    expect(courtyard.openness).toBeGreaterThan(0);
    expect(courtyard.character.wetGain).toBeGreaterThan(AUDIO_ROOM_CHARACTER_VOID.wetGain + 0.03);
  });
});
