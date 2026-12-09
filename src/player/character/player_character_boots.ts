import * as THREE from 'three';
import { PLAYER_CHARACTER_BONE } from './player_character_bone_ids.js';
import {
  PlayerCharacterGearPlates,
  type PlayerCharacterGearKit,
  type PlayerCharacterGearSide,
} from './player_character_gear_plates.js';
import type { PlayerCharacterRig } from './player_character_rig.js';

/** How far the boot sits out from the ankle bone, toward the outside. */
const PLAYER_CHARACTER_BOOT_OUTSET = 0.01;

const scratchAnchor = new THREE.Vector3();

/**
 * The boot plates (under the ankle, +Z ahead): a thick dark sole with a glowing
 * seam, a steel shell over the foot with a rounded toe cap, and a steel shaft
 * up the shin closed by a dark strap and a glowing cuff.
 */
const PLAYER_CHARACTER_BOOTS: PlayerCharacterGearKit = {
  plates: [
    { size: [0.15, 0.04, 0.33], at: [0, 0.02, 0.065], material: 'dark', bone: 'end' },
    { size: [0.156, 0.012, 0.31], at: [0, 0.044, 0.065], material: 'glow', bone: 'end' },
    { size: [0.14, 0.09, 0.26], at: [0, 0.09, 0.07], material: 'steel', bone: 'end' },
    { size: [0.146, 0.075, 0.1], at: [0, 0.075, 0.18], material: 'steel', bone: 'end' },
    { size: [0.15, 0.07, 0.045], at: [0, 0.06, -0.085], material: 'dark', bone: 'end' },
    { size: [0.15, 0.2, 0.15], at: [0, 0.21, -0.005], material: 'steel', bone: 'limb' },
    { size: [0.156, 0.03, 0.156], at: [0, 0.16, -0.005], material: 'dark', bone: 'limb' },
    { size: [0.162, 0.035, 0.162], at: [0, 0.3, -0.005], material: 'glow', bone: 'limb' },
  ],
  sides: [
    { sign: 1, end: PLAYER_CHARACTER_BONE.footLeft, limb: PLAYER_CHARACTER_BONE.lowerLegLeft },
    { sign: -1, end: PLAYER_CHARACTER_BONE.footRight, limb: PLAYER_CHARACTER_BONE.lowerLegRight },
  ],
  frame: playerCharacterBootFrame,
};

/**
 * Writes a boot's fit frame: on the floor under the ankle, a little out.
 *
 * @param rig Character rig in its rest pose.
 * @param side Side of the body.
 * @param foot Foot bone.
 * @param out Frame written (rig root space).
 */
function playerCharacterBootFrame(
  rig: PlayerCharacterRig,
  side: PlayerCharacterGearSide,
  foot: THREE.Bone,
  out: THREE.Matrix4,
): void {
  rig.root.worldToLocal(foot.getWorldPosition(scratchAnchor));
  out.makeTranslation(scratchAnchor.x + side.sign * PLAYER_CHARACTER_BOOT_OUTSET, 0, scratchAnchor.z);
}

/**
 * Metal gravity boots on a character: steel plates fitted around the feet and
 * parented to the foot and shin bones, so they follow every step.
 */
export class PlayerCharacterBoots extends PlayerCharacterGearPlates {
  /**
   * Fits the boots to a rig in its rest pose (hidden until shown).
   *
   * @param rig Character rig, freshly built.
   * @param tag Flags the plates like the rest of the character.
   */
  constructor(rig: PlayerCharacterRig, tag: (object: THREE.Object3D) => void) {
    super(rig, tag, PLAYER_CHARACTER_BOOTS);
  }
}
