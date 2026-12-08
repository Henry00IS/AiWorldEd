import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { ManagerSelection } from '@/selection/object/manager_selection.js';
import { audioSpaceProbe } from '@/audio/space/audio_space_probe.js';
import { bindEditorAudioSpaceProbe } from '@/audio/space/audio_space_probe_bind.js';
import { AUDIO_ROOM_CHARACTER_VOID } from '@/audio/space/audio_room_character.js';

describe('bindEditorAudioSpaceProbe', () => {
  afterEach(() => {
    audioSpaceProbe.bind(null);
  });

  it('hears visible world walls and ignores selected or hidden ones', () => {
    const world = new THREE.Group();
    const wall = addBox(world, 3);
    const selection = new Set<THREE.Mesh>();
    bindEditorAudioSpaceProbe(world, { getSelectedObjects: () => selection } as unknown as ManagerSelection);
    const origin = new THREE.Vector3(0, 0, 0);
    expect(audioSpaceProbe.sampleRoomCharacterAt(origin)).not.toBe(AUDIO_ROOM_CHARACTER_VOID);
    selection.add(wall);
    expect(audioSpaceProbe.sampleRoomCharacterAt(origin)).toBe(AUDIO_ROOM_CHARACTER_VOID);
    selection.clear();
    wall.visible = false;
    expect(audioSpaceProbe.sampleRoomCharacterAt(origin)).toBe(AUDIO_ROOM_CHARACTER_VOID);
  });

  it('follows walls added and removed between samples', () => {
    const world = new THREE.Group();
    bindEditorAudioSpaceProbe(world, { getSelectedObjects: () => new Set() } as unknown as ManagerSelection);
    const origin = new THREE.Vector3(0, 0, 0);
    expect(audioSpaceProbe.sampleRoomCharacterAt(origin)).toBe(AUDIO_ROOM_CHARACTER_VOID);
    const wall = addBox(world, 2);
    expect(audioSpaceProbe.sampleRoomCharacterAt(origin)).not.toBe(AUDIO_ROOM_CHARACTER_VOID);
    world.remove(wall);
    expect(audioSpaceProbe.sampleRoomCharacterAt(origin)).toBe(AUDIO_ROOM_CHARACTER_VOID);
  });
});

/**
 * Adds a wall box on +X to the world.
 *
 * @param world World root.
 * @param distance Wall distance on +X.
 * @returns Wall mesh.
 */
function addBox(world: THREE.Group, distance: number): THREE.Mesh {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 4, 4));
  wall.position.set(distance, 0, 0);
  world.add(wall);
  world.updateMatrixWorld(true);
  return wall;
}
