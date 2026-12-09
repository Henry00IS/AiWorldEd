import * as THREE from 'three';
import { PLAYER_CHARACTER_BONE } from './player_character_bone_ids.js';
import {
  PlayerCharacterGearPlates,
  type PlayerCharacterGearKit,
  type PlayerCharacterGearSide,
} from './player_character_gear_plates.js';
import type { PlayerCharacterRig } from './player_character_rig.js';

const scratchWrist = new THREE.Vector3();
const scratchElbow = new THREE.Vector3();
const scratchAlong = new THREE.Vector3();
const scratchAcross = new THREE.Vector3();
const scratchThrough = new THREE.Vector3();

/**
 * The glove plates (at the wrist, +Z down the hand, +X ahead of the body): a
 * steel shell over the hand closed by a dark knuckle guard, a glowing seam at
 * the wrist, and a steel cuff up the forearm with a dark strap and a glowing
 * rim, in the style of the gravity boots.
 */
const PLAYER_CHARACTER_GLOVES: PlayerCharacterGearKit = {
  plates: [
    { size: [0.095, 0.06, 0.09], at: [0, 0, 0.05], material: 'steel', bone: 'end' },
    { size: [0.1, 0.065, 0.035], at: [0, 0, 0.105], material: 'dark', bone: 'end' },
    { size: [0.1, 0.066, 0.012], at: [0, 0, 0], material: 'glow', bone: 'end' },
    { size: [0.095, 0.085, 0.1], at: [0, 0, -0.06], material: 'steel', bone: 'limb' },
    { size: [0.1, 0.09, 0.025], at: [0, 0, -0.03], material: 'dark', bone: 'limb' },
    { size: [0.104, 0.094, 0.016], at: [0, 0, -0.11], material: 'glow', bone: 'limb' },
  ],
  sides: [
    { sign: 1, end: PLAYER_CHARACTER_BONE.handLeft, limb: PLAYER_CHARACTER_BONE.lowerArmLeft },
    { sign: -1, end: PLAYER_CHARACTER_BONE.handRight, limb: PLAYER_CHARACTER_BONE.lowerArmRight },
  ],
  frame: playerCharacterGloveFrame,
};

/**
 * Writes a glove's fit frame: at the wrist, its +Z along the forearm toward the
 * fingers and its +X ahead of the body.
 *
 * @param rig Character rig in its rest pose.
 * @param side Side of the body.
 * @param hand Hand bone.
 * @param out Frame written (rig root space).
 */
function playerCharacterGloveFrame(
  rig: PlayerCharacterRig,
  side: PlayerCharacterGearSide,
  hand: THREE.Bone,
  out: THREE.Matrix4,
): void {
  const wrist = rig.root.worldToLocal(hand.getWorldPosition(scratchWrist));
  const elbow = rig.bones.get(side.limb)?.getWorldPosition(scratchElbow);
  const along = scratchAlong.subVectors(wrist, elbow ? rig.root.worldToLocal(elbow) : wrist);
  if (along.lengthSq() < 1e-8) along.set(0, -1, 0);
  along.normalize();
  const across = scratchAcross.set(0, 0, 1).addScaledVector(along, -along.z).normalize();
  const through = scratchThrough.crossVectors(along, across);
  out.makeBasis(across, through, along).setPosition(wrist);
}

/**
 * Steel climbing gloves on a character: plates fitted around the hands and
 * parented to the hand and forearm bones, so they follow every grip.
 */
export class PlayerCharacterGloves extends PlayerCharacterGearPlates {
  /**
   * Fits the gloves to a rig in its rest pose (hidden until shown).
   *
   * @param rig Character rig, freshly built.
   * @param tag Flags the plates like the rest of the character.
   */
  constructor(rig: PlayerCharacterRig, tag: (object: THREE.Object3D) => void) {
    super(rig, tag, PLAYER_CHARACTER_GLOVES);
  }
}
