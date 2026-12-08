import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioSpaceProbe } from '@/audio/space/audio_space_probe.js';
import { AUDIO_ROOM_CHARACTER_VOID } from '@/audio/space/audio_room_character.js';
import {
  createTestBox,
  createTestClock,
  createTestProbe,
  createTestRoom,
  expectFiniteCharacter,
  relativeDifference,
  settleEstimateAt,
} from './audio_space_test_scene.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

describe('AudioSpaceProbe', () => {
  it('returns open air when unbound or when the world is empty', () => {
    expect(new AudioSpaceProbe().sampleRoomCharacterAt(at(0, 0, 0))).toBe(AUDIO_ROOM_CHARACTER_VOID);
    expect(settleEstimateAt(createTestProbe([]), at(0, 1.6, 0)).character).toBe(AUDIO_ROOM_CHARACTER_VOID);
  });

  it('measures a closed 10 × 4 × 10 room close to its true volume and mean free path', () => {
    const estimate = settleEstimateAt(createTestProbe(createTestRoom(at(-5, 0, -5), at(5, 4, 5))), at(0, 2, 0));
    expect(relativeDifference(estimate.acoustics.volume, 400)).toBeLessThan(0.1);
    expect(relativeDifference(estimate.acoustics.meanFreePath, (4 * 400) / 360)).toBeLessThan(0.15);
    expect(estimate.openness).toBe(0);
    expectFiniteCharacter(estimate.character);
  });

  it('hears a pillared hallway the same wherever the sound stands between the pillars', () => {
    const meshes = createTestRoom(at(-1.5, 0, -20), at(1.5, 3, 20));
    for (let z = -18; z <= 18; z += 3) {
      meshes.push(createTestBox(0.6, 3, 0.6, at(-1.2, 1.5, z)), createTestBox(0.6, 3, 0.6, at(1.2, 1.5, z)));
    }
    const estimates = [0, 0.5, 1, 1.5, 2, 2.5, 3].map((z) => settleEstimateAt(createTestProbe(meshes), at(0, 1.6, z)));
    const spread = (read: (estimate: (typeof estimates)[number]) => number): number =>
      relativeDifference(Math.max(...estimates.map(read)), Math.min(...estimates.map(read)));
    expect(spread((estimate) => estimate.acoustics.meanFreePath)).toBeLessThan(0.12);
    expect(spread((estimate) => estimate.character.tailDelayScale)).toBeLessThan(0.12);
    expect(spread((estimate) => estimate.character.wetGain)).toBeLessThan(0.12);
  });

  it('keeps a big hall sounding big right next to its wall and in its corner', () => {
    const hall = createTestRoom(at(-15, 0, -15), at(15, 10, 15));
    const center = settleEstimateAt(createTestProbe(hall), at(0, 1.6, 0));
    const wall = settleEstimateAt(createTestProbe(hall), at(14.5, 1.6, 0));
    const corner = settleEstimateAt(createTestProbe(hall), at(14.5, 1.6, 14.5));
    expect(relativeDifference(center.acoustics.volume, wall.acoustics.volume)).toBeLessThan(0.15);
    expect(relativeDifference(center.acoustics.volume, corner.acoustics.volume)).toBeLessThan(0.15);
    expect(Math.abs(center.character.wetGain - corner.character.wetGain)).toBeLessThan(0.02);
  });

  it('lets a sound in a small niche hear the hall it opens onto', () => {
    const meshes = createTestRoom(at(-15, 0, -15), at(15, 10, 15)).filter((_, index) => index !== 5);
    meshes.push(createTestBox(13, 10.5, 0.5, at(-8.5, 5, 15.25)), createTestBox(16, 10.5, 0.5, at(8, 5, 15.25)));
    meshes.push(createTestBox(1.2, 7.5, 0.5, at(-1.4, 6.5, 15.25)));
    meshes.push(...createTestRoom(at(-2, 0, 15.5), at(-0.8, 2.5, 16.5)).filter((_, index) => index !== 4));
    const inNiche = settleEstimateAt(createTestProbe(meshes), at(-1.4, 0.5, 16.2));
    const closedNiche = settleEstimateAt(
      createTestProbe(createTestRoom(at(-2, 0, 15.5), at(-0.8, 2.5, 16.5))),
      at(-1.4, 0.5, 16.2),
    );
    expect(inNiche.character.wetGain).toBeGreaterThan(closedNiche.character.wetGain + 0.05);
    expect(inNiche.acoustics.estimatedRt60Seconds).toBeGreaterThan(closedNiche.acoustics.estimatedRt60Seconds * 4);
  });

  it('lets bounces find the rest of the room around a corner through a doorway', () => {
    const closed = createTestRoom(at(-10, 0, -5), at(10, 3, 5));
    const withDoor = [...closed, createTestBox(0.5, 3, 8, at(0, 1.5, -1))];
    closed.push(createTestBox(0.5, 3, 10, at(0, 1.5, 0)));
    const throughDoor = settleEstimateAt(createTestProbe(withDoor), at(-5, 1.5, -3));
    const sealed = settleEstimateAt(createTestProbe(closed), at(-5, 1.5, -3));
    expect(throughDoor.acoustics.meanFreePath).toBeGreaterThan(sealed.acoustics.meanFreePath);
    expect(throughDoor.acoustics.estimatedRt60Seconds).toBeGreaterThan(sealed.acoustics.estimatedRt60Seconds);
  });

  it('treats bare ground as open air and a courtyard as partly enclosed', () => {
    const ground = settleEstimateAt(createTestProbe([createTestBox(200, 1, 200, at(0, -0.5, 0))]), at(0, 0, 0));
    expect(ground.character.wetGain).toBeCloseTo(AUDIO_ROOM_CHARACTER_VOID.wetGain, 6);
    const courtyard = settleEstimateAt(
      createTestProbe(createTestRoom(at(-5, 0, -5), at(5, 4, 5)).filter((_, i) => i !== 3)),
      at(0, 1.6, 0),
    );
    expect(courtyard.openness).toBeGreaterThan(0);
    expect(courtyard.character.wetGain).toBeGreaterThan(AUDIO_ROOM_CHARACTER_VOID.wetGain + 0.03);
  });

  it('lifts a sound resting on the floor to ear height instead of sampling inside the floor', () => {
    const room = createTestRoom(at(-5, 0, -5), at(5, 4, 5));
    const onFloor = settleEstimateAt(createTestProbe(room), at(0, 0, 0));
    expect(relativeDifference(onFloor.acoustics.volume, 400)).toBeLessThan(0.1);
  });

  it('converges to exactly the same estimate however the work is spread over frames', () => {
    const meshes = createTestRoom(at(-4, 0, -6), at(4, 3, 6));
    meshes.push(createTestBox(1, 3, 1, at(1, 1.5, 2)));
    const fast = settleEstimateAt(createTestProbe(meshes), at(0.3, 1.2, -1));
    const clock = createTestClock();
    const slow = new AudioSpaceProbe({ clock: clock.read, frameBudgetMs: 0.0001 });
    slow.bind({ getProbeOrigin: () => at(0, 0, 0), getSolidMeshes: () => meshes });
    slow.sampleRoomEstimateAt(at(0.3, 1.2, -1));
    for (let frame = 0; frame < 2000; frame++) {
      clock.now += 0.001;
      slow.tick(16, null);
    }
    expect(slow.sampleRoomEstimateAt(at(0.3, 1.2, -1)).character).toEqual(fast.character);
  });

  it('does no work while the user is editing', () => {
    let editing = true;
    const probe = new AudioSpaceProbe({ clock: () => 0, frameBudgetMs: 1000 });
    probe.bind({
      getProbeOrigin: () => at(0, 0, 0),
      getSolidMeshes: () => createTestRoom(at(-2, 0, -2), at(2, 3, 2)),
      isEditingBusy: () => editing,
    });
    const primed = probe.sampleRoomEstimateAt(at(0, 1, 0)).sampleCount;
    probe.tick(16, null);
    expect(probe.sampleRoomEstimateAt(at(0, 1, 0)).sampleCount).toBe(primed);
    editing = false;
    probe.tick(16, null);
    expect(probe.sampleRoomEstimateAt(at(0, 1, 0)).sampleCount).toBeGreaterThan(primed);
  });

  it('follows a wall moved away once the scene refreshes and the window renews', () => {
    const clock = createTestClock();
    const meshes = createTestRoom(at(-3, 0, -3), at(3, 3, 3));
    const probe = createTestProbe(meshes, clock);
    const before = settleEstimateAt(probe, at(0, 1.5, 0));
    meshes[1]!.position.x += 20;
    meshes[1]!.updateMatrixWorld(true);
    meshes.push(...createTestRoom(at(-3, 0, -3), at(23, 3, 3)).filter((_, index) => index !== 0 && index !== 1));
    clock.now += 300;
    const after = settleEstimateAt(probe, at(0, 1.5, 0));
    expect(after.acoustics.volume).toBeGreaterThan(before.acoustics.volume * 1.5);
  });

  it('serves many remote sounds through a small pool and stays finite', () => {
    const probe = createTestProbe(createTestRoom(at(-40, 0, -40), at(40, 6, 40)));
    for (let player = 0; player < 12; player++) {
      const character = probe.sampleRoomCharacterAt(at(player * 6 - 36, 1, (player % 3) * 20 - 20));
      expectFiniteCharacter(character);
    }
    probe.tick(16, at(0, 1.6, 0));
    expectFiniteCharacter(probe.getListenerRoomCharacter());
  });

  it('reuses the listener probe for sounds right next to the listener', () => {
    const probe = createTestProbe(createTestRoom(at(-5, 0, -5), at(5, 4, 5)));
    for (let frame = 0; frame < 20; frame++) probe.tick(16, at(0, 1.6, 0));
    expect(probe.sampleRoomCharacterAt(at(0.5, 1.6, 0))).toBe(probe.getListenerRoomCharacter());
  });

  it('stays inside a small budget in a huge world of thousands of objects', () => {
    const meshes: THREE.Mesh[] = [];
    for (let index = 0; index < 3000; index++) {
      meshes.push(
        createTestBox(2, 2 + (index % 7), 2, at(((index * 37) % 1000) - 500, 1, ((index * 91) % 1000) - 500)),
      );
    }
    const probe = new AudioSpaceProbe({ frameBudgetMs: 0.5 });
    probe.bind({ getProbeOrigin: () => at(0, 0, 0), getSolidMeshes: () => meshes });
    probe.sampleRoomCharacterAt(at(3, 1, 3));
    probe.tick(16, at(0, 1.6, 0));
    for (let frame = 0; frame < 30; frame++) probe.tick(16, at(0, 1.6, 0));
    expect(probe.getLastTickUsedMs()).toBeLessThan(5);
    expectFiniteCharacter(probe.getListenerRoomCharacter());
  });
});
