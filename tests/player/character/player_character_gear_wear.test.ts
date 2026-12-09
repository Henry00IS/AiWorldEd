import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { playerCharacterBuildRig } from '@/player/character/player_character_rig.js';
import { PLAYER_CHARACTER_BONE } from '@/player/character/player_character_bone_ids.js';
import { PlayerCharacterGearWear } from '@/player/character/player_character_gear_wear.js';
import {
  playerCharacterLoadModelFromArrayBuffer,
  playerCharacterResetModelLoader,
} from '@/player/character/player_character_model_loader.js';

describe('PlayerCharacterGearWear', () => {
  beforeAll(async () => {
    playerCharacterResetModelLoader();
    await playerCharacterLoadModelFromArrayBuffer(
      readFileSync(resolve(process.cwd(), 'src/player/assets/character.glb')),
    );
  });

  it('shows boots with the gravity boots, gloves with the climbing kit, and nothing without gear', () => {
    const rig = playerCharacterBuildRig();
    const tagged: THREE.Object3D[] = [];
    const wear = new PlayerCharacterGearWear(rig, (object) => tagged.push(object), 'climb');
    const hand = rig.bones.get(PLAYER_CHARACTER_BONE.handLeft);
    const foot = rig.bones.get(PLAYER_CHARACTER_BONE.footLeft);
    const shown = (bone: THREE.Object3D | undefined): boolean =>
      tagged.some((mesh) => mesh.parent === bone && mesh.visible);
    expect([shown(hand), shown(foot)]).toEqual([true, false]);
    wear.wear('boots');
    expect([shown(hand), shown(foot)]).toEqual([false, true]);
    wear.wear('none');
    expect([shown(hand), shown(foot)]).toEqual([false, false]);
    wear.dispose();
    expect(tagged.every((mesh) => mesh.parent === null)).toBe(true);
  });
});
