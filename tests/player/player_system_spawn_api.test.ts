import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PLAYER_SYSTEM_SPAWN_SET_STATUS, PlayerSystem } from '@/player/player_system.js';
import type { ManagerInput } from '@/input/manager_input.js';
import {
  playerCharacterLoadModelFromArrayBuffer,
  playerCharacterResetModelLoader,
} from '@/player/character/player_character_model_loader.js';

/**
 * Builds a player system without perspective panes.
 *
 * @param shown Collected status messages.
 * @param helpers Helper layer group.
 * @returns Player system.
 */
function system(shown: string[], helpers: THREE.Group): PlayerSystem {
  return new PlayerSystem({
    worldRoot: new THREE.Group(),
    inputManager: {} as ManagerInput,
    getEditorWindow: () => null,
    getPerspectiveViewports: () => [],
    getInteractiveViewports: () => [],
    showStatusMessage: (message) => shown.push(message),
    helperAdd: (object) => helpers.add(object),
    helperRemove: (object) => helpers.remove(object),
  });
}

beforeAll(async () => {
  playerCharacterResetModelLoader();
  await playerCharacterLoadModelFromArrayBuffer(
    readFileSync(resolve(process.cwd(), 'src/player/assets/character.glb')),
  );
});

/** Placing the play spawn without the figurine drag, as VR does. */
describe('PlayerSystem spawn API', () => {
  it('places the spawn and its marker at a pose, then clears it', () => {
    const shown: string[] = [];
    const helpers = new THREE.Group();
    const player = system(shown, helpers);
    expect(player.hasSpawn()).toBe(false);
    player.spawnPlace(new THREE.Vector3(2, 0, -3), Math.PI / 2);
    expect(player.hasSpawn()).toBe(true);
    expect(shown).toContain(PLAYER_SYSTEM_SPAWN_SET_STATUS);
    expect(helpers.children.length).toBeGreaterThan(0);
    player.spawnClear();
    expect(player.hasSpawn()).toBe(false);
  });
});
