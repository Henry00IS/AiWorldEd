import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { playerCharacterBuildRig } from '@/player/character/player_character_rig.js';
import { PLAYER_CHARACTER_BONE } from '@/player/character/player_character_bone_ids.js';
import { PlayerCharacterGloves } from '@/player/character/player_character_gloves.js';
import {
  playerCharacterLoadModelFromArrayBuffer,
  playerCharacterResetModelLoader,
} from '@/player/character/player_character_model_loader.js';

describe('PlayerCharacterGloves', () => {
  beforeAll(async () => {
    playerCharacterResetModelLoader();
    await playerCharacterLoadModelFromArrayBuffer(
      readFileSync(resolve(process.cwd(), 'src/player/assets/character.glb')),
    );
  });

  it('fits steel gloves around both hands, riding on the hand and forearm bones', () => {
    const rig = playerCharacterBuildRig();
    const tagged: THREE.Object3D[] = [];
    const gloves = new PlayerCharacterGloves(rig, (object) => tagged.push(object));
    expect(gloves.isVisible()).toBe(false);
    gloves.setVisible(true);
    rig.root.updateMatrixWorld(true);
    const hand = rig.bones.get(PLAYER_CHARACTER_BONE.handLeft);
    const wrist = hand?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
    const left = new THREE.Box3();
    tagged.filter((mesh) => mesh.getWorldPosition(new THREE.Vector3()).x > 0).forEach((m) => left.expandByObject(m));
    expect(tagged).toHaveLength(12);
    expect(left.containsPoint(wrist)).toBe(true);
    expect(left.getSize(new THREE.Vector3()).length()).toBeLessThan(0.45);
    hand?.rotateZ(0.8);
    rig.root.updateMatrixWorld(true);
    const moved = new THREE.Box3();
    tagged.filter((mesh) => mesh.parent === hand).forEach((mesh) => moved.expandByObject(mesh));
    expect(moved.isEmpty()).toBe(false);
    expect(moved.containsBox(left)).toBe(false);
    gloves.dispose();
    expect(tagged.every((mesh) => mesh.parent === null)).toBe(true);
  });
});
