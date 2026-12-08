import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { ManagerSelection } from '@/selection/object/manager_selection.js';
import { audioSpaceProbe } from '@/audio/space/audio_space_probe.js';
import { bindEditorAudioSpaceProbe } from '@/audio/space/audio_space_probe_bind.js';
import { AUDIO_ROOM_CHARACTER_VOID } from '@/audio/space/audio_room_character.js';
import { SOLID_BRUSH_USERDATA_KEY } from '@/solid/model/solid_brush_visual.js';
import { createTestRoom, settleEstimateAt } from './audio_space_test_scene.js';

const SELECTION = { getSelectedObjects: () => new Set() } as unknown as ManagerSelection;
const EAR = new THREE.Vector3(0, 1.5, 0);

describe('bindEditorAudioSpaceProbe', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance'] });
  });

  afterEach(() => {
    audioSpaceProbe.bind(null);
    vi.useRealTimers();
  });

  it('hears visible world walls, including selected ones', () => {
    const world = new THREE.Group();
    const walls = addRoom(world);
    bindEditorAudioSpaceProbe(world, { getSelectedObjects: () => new Set(walls) } as unknown as ManagerSelection);
    expect(settleEstimateAt(audioSpaceProbe, EAR).character).not.toBe(AUDIO_ROOM_CHARACTER_VOID);
  });

  it('ignores hidden walls, Object editing hulls and meshes with invisible materials', () => {
    const world = new THREE.Group();
    const walls = addRoom(world);
    walls[0]!.visible = false;
    walls[1]!.userData[SOLID_BRUSH_USERDATA_KEY] = true;
    (walls[2]!.material as THREE.Material).visible = false;
    walls.slice(3).forEach((wall) => (wall.visible = false));
    bindEditorAudioSpaceProbe(world, SELECTION);
    expect(settleEstimateAt(audioSpaceProbe, EAR).character).toBe(AUDIO_ROOM_CHARACTER_VOID);
  });

  it('follows walls added and removed once the scene refreshes', () => {
    const world = new THREE.Group();
    bindEditorAudioSpaceProbe(world, SELECTION);
    expect(settleEstimateAt(audioSpaceProbe, EAR).character).toBe(AUDIO_ROOM_CHARACTER_VOID);
    const walls = addRoom(world);
    vi.advanceTimersByTime(300);
    expect(settleEstimateAt(audioSpaceProbe, EAR).character).not.toBe(AUDIO_ROOM_CHARACTER_VOID);
    walls.forEach((wall) => world.remove(wall));
    vi.advanceTimersByTime(300);
    settleEstimateAt(audioSpaceProbe, EAR);
    vi.advanceTimersByTime(1000);
    expect(audioSpaceProbe.sampleRoomCharacterAt(EAR)).toBe(AUDIO_ROOM_CHARACTER_VOID);
  });
});

/**
 * Adds a closed 6 × 3 × 6 room to the world.
 *
 * @param world World root.
 * @returns Wall meshes.
 */
function addRoom(world: THREE.Group): THREE.Mesh[] {
  const walls = createTestRoom(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 3, 3));
  walls.forEach((wall) => world.add(wall));
  world.updateMatrixWorld(true);
  return walls;
}
