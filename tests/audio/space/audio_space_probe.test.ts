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
import { createTwoRoomWorld } from './grid/audio_space_grid_test_world.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

describe('AudioSpaceProbe', () => {
  it('returns open air when unbound or when the world is empty', () => {
    expect(new AudioSpaceProbe().sampleRoomCharacterAt(at(0, 0, 0))).toBe(AUDIO_ROOM_CHARACTER_VOID);
    expect(settleEstimateAt(createTestProbe([]), at(0, 1.6, 0)).character).toBe(AUDIO_ROOM_CHARACTER_VOID);
  });

  it('lifts a sound resting on the floor to ear height instead of sampling inside the floor', () => {
    const onFloor = settleEstimateAt(createTestProbe(createTestRoom(at(-5, 0, -5), at(5, 4, 5))), at(0.3, 0, 0.4));
    expect(relativeDifference(onFloor.acoustics.volume, 400)).toBeLessThan(0.1);
  });

  it('gives every sound in a cell the same estimate, however the work was spread over frames', () => {
    const meshes = createTestRoom(at(-4, 0, -6), at(4, 3, 6));
    meshes.push(createTestBox(1, 3, 1, at(1, 1.5, 2)));
    const fast = settleEstimateAt(createTestProbe(meshes), at(0.3, 1.2, -1));
    const clock = createTestClock();
    const slow = new AudioSpaceProbe({ clock: clock.read, frameBudgetMs: 0.0001 });
    slow.bind({ getProbeOrigin: () => at(0, 0, 0), getSolidMeshes: () => meshes });
    slow.sampleRoomEstimateAt(at(1.7, 0.4, -1.9));
    for (let frame = 0; frame < 2000; frame++) {
      clock.now += 1;
      slow.tick(16, null);
    }
    expect(slow.sampleRoomEstimateAt(at(1.7, 0.4, -1.9)).character).toEqual(fast.character);
  });

  it('does no work while the user is editing', () => {
    let editing = true;
    const probe = new AudioSpaceProbe({ clock: () => 0, frameBudgetMs: 1000 });
    const room = createTestRoom(at(-2, 0, -2), at(2, 3, 2));
    probe.bind({ getProbeOrigin: () => at(0, 0, 0), getSolidMeshes: () => room, isEditingBusy: () => editing });
    const primed = probe.sampleRoomEstimateAt(at(0, 1, 0)).sampleCount;
    probe.tick(16, null);
    expect(probe.sampleRoomEstimateAt(at(0, 1, 0)).sampleCount).toBe(primed);
    editing = false;
    probe.tick(16, null);
    expect(probe.sampleRoomEstimateAt(at(0, 1, 0)).sampleCount).toBeGreaterThan(primed);
  });

  it('re-hears a room after a wall is moved, easing from the old estimate to the new one', () => {
    const clock = createTestClock();
    const meshes = createTestRoom(at(-3, 0, -3), at(3, 3, 3));
    const probe = createTestProbe(meshes, clock);
    const before = settleEstimateAt(probe, at(0, 1.5, 0));
    meshes[1]!.position.x += 20;
    meshes[1]!.updateMatrixWorld(true);
    meshes.push(...createTestRoom(at(-3, 0, -3), at(23, 3, 3)).filter((_, index) => index !== 0 && index !== 1));
    clock.now += 300;
    probe.sampleRoomEstimateAt(at(0, 1.5, 0));
    for (let frame = 0; frame < 40; frame++) ((clock.now += 1), probe.tick(16, null));
    const easing = probe.sampleRoomEstimateAt(at(0, 1.5, 0));
    const after = settleEstimateAt(probe, at(0, 1.5, 0));
    expect(after.acoustics.volume).toBeGreaterThan(before.acoustics.volume * 1.5);
    expect(easing.character.tailDelayScale).toBeGreaterThan(before.character.tailDelayScale);
    expect(easing.character.tailDelayScale).toBeLessThan(after.character.tailDelayScale);
  });

  it('answers sounds in cells heard before at once and serves many remote sounds through a small pool', () => {
    const probe = createTestProbe(createTestRoom(at(-40, 0, -40), at(40, 6, 40)));
    const spots = Array.from({ length: 12 }, (_, player) => at(player * 6 - 36, 1, (player % 3) * 20 - 20));
    spots.forEach((spot) => settleEstimateAt(probe, spot));
    spots.forEach((spot) => {
      const estimate = probe.sampleRoomEstimateAt(spot);
      expect(estimate.sampleCount).toBe(128);
      expectFiniteCharacter(estimate.character);
    });
    expect(probe.getFieldCellCount()).toBe(12);
  });

  it('keeps cell estimates when small objects move, but not when a big one does', () => {
    const clock = createTestClock();
    const meshes = createTestRoom(at(-8, 0, -8), at(8, 4, 8));
    const balls = Array.from({ length: 200 }, (_, index) =>
      createTestBox(0.3, 0.3, 0.3, at((index % 14) - 7, 0.5, Math.floor(index / 14) - 7)),
    );
    meshes.push(...balls);
    const probe = createTestProbe(meshes, clock);
    const settled = settleEstimateAt(probe, at(1, 1, 1));
    balls.forEach((ball) => ((ball.position.y += 1), ball.updateMatrixWorld(true)));
    clock.now += 300;
    expect(probe.sampleRoomEstimateAt(at(1, 1, 1))).toBe(settled);
    meshes.push(createTestBox(4, 4, 4, at(4, 2, 4)));
    clock.now += 300;
    probe.sampleRoomEstimateAt(at(1, 1, 1));
    expect(settleEstimateAt(probe, at(1, 1, 1))).not.toBe(settled);
  });

  it('frees the field of a deleted building gradually once nobody hears it', () => {
    const clock = createTestClock();
    const meshes = createTestRoom(at(-20, 0, -20), at(20, 8, 20));
    const probe = createTestProbe(meshes, clock);
    for (let x = -18; x < 18; x += 4)
      for (let z = -18; z < 10; z += 4) probe.sampleRoomEstimateAt(at(x + 0.5, 1, z + 0.5));
    const before = probe.getFieldCellCount();
    meshes.length = 0;
    clock.now += 61000;
    const counts: number[] = [];
    for (let frame = 0; frame < 4; frame++)
      ((clock.now += 16), probe.tick(16, null), counts.push(probe.getFieldCellCount()));
    expect(before).toBe(63);
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts.at(-1)).toBe(0);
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

  it('builds rooms from bound solid models during ticks and shares fully inside one closed room', () => {
    const solid = createTwoRoomWorld(false);
    const probe = new AudioSpaceProbe({ clock: createTestClock().read, frameBudgetMs: 1000 });
    probe.bind({ getProbeOrigin: () => at(0, 0, 0), getSolidMeshes: () => [], getSolidModels: () => [solid.model] });
    for (let frame = 0; frame < 400 && !(probe.getRoomGrid().isIdle() && probe.getRoomGrid().getMap()); frame++) {
      probe.tick(16, at(0.5, 1.5, 0.5));
    }
    expect(probe.getRoomGrid().getMap()).not.toBeNull();
    expect(probe.resolveListenerShare(at(5.5, 1.5, 5.5))).toBe(1);
    probe.bind(null);
    expect(probe.getRoomGrid().getMemoryBytes()).toBe(0);
  });
});
