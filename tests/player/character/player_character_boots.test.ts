import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { playerCharacterBuildRig } from '@/player/character/player_character_rig.js';
import { PLAYER_CHARACTER_BONE } from '@/player/character/player_character_bone_ids.js';
import { PlayerCharacterBoots } from '@/player/character/player_character_boots.js';
import {
  playerCharacterLoadModelFromArrayBuffer,
  playerCharacterResetModelLoader,
} from '@/player/character/player_character_model_loader.js';

describe('PlayerCharacterBoots', () => {
  beforeAll(async () => {
    playerCharacterResetModelLoader();
    await playerCharacterLoadModelFromArrayBuffer(
      readFileSync(resolve(process.cwd(), 'src/player/assets/character.glb')),
    );
  });

  it('fits steel boots around both feet on the floor, riding on the foot and shin bones', () => {
    const rig = playerCharacterBuildRig();
    const tagged: THREE.Object3D[] = [];
    const boots = new PlayerCharacterBoots(rig, (object) => tagged.push(object));
    expect(boots.isVisible()).toBe(false);
    boots.setVisible(true);
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root.children[0] ?? rig.root);
    const bootBox = new THREE.Box3();
    tagged.forEach((mesh) => bootBox.expandByObject(mesh));
    expect(tagged.length).toBeGreaterThan(0);
    expect(bootBox.min.y).toBeGreaterThan(-0.02);
    expect(bootBox.max.y).toBeLessThan(0.45);
    expect(bootBox.min.x).toBeLessThan(-0.1);
    expect(bootBox.max.x).toBeGreaterThan(0.1);
    expect(box.isEmpty()).toBe(false);
    const foot = rig.bones.get(PLAYER_CHARACTER_BONE.footLeft);
    foot?.rotateX(0.6);
    rig.root.updateMatrixWorld(true);
    const moved = new THREE.Box3();
    tagged.forEach((mesh) => moved.expandByObject(mesh));
    expect(moved.equals(bootBox)).toBe(false);
    boots.dispose();
    expect(tagged.every((mesh) => mesh.parent === null)).toBe(true);
  });
});
