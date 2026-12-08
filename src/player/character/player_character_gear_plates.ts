import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { PlayerCharacterBoneId } from './player_character_bone_ids.js';
import type { PlayerCharacterRig } from './player_character_rig.js';

/**
 * One plate of a piece of gear: size and center (meters, in the side's fit
 * frame), look and the bone it rides on (the hand or foot, or the limb above).
 */
export interface PlayerCharacterGearPlate {
  size: readonly [number, number, number];
  at: readonly [number, number, number];
  material: 'steel' | 'dark' | 'glow';
  bone: 'end' | 'limb';
}

/** A side of the body a piece of gear is worn on. */
export interface PlayerCharacterGearSide {
  /** 1 for the left side (+X), -1 for the right. */
  sign: number;
  /** Hand or foot bone. */
  end: PlayerCharacterBoneId;
  /** Lower arm or leg bone. */
  limb: PlayerCharacterBoneId;
}

/** Steel gear for both sides of the body: its plates and where they sit. */
export interface PlayerCharacterGearKit {
  plates: readonly PlayerCharacterGearPlate[];
  sides: readonly PlayerCharacterGearSide[];
  /**
   * Writes a side's fit frame in the rig root's space (rest pose), the space
   * the plates' centers are given in.
   */
  frame: (rig: PlayerCharacterRig, side: PlayerCharacterGearSide, end: THREE.Bone, out: THREE.Matrix4) => void;
}

/** Rounding of the plates' edges. */
const PLAYER_CHARACTER_GEAR_ROUNDING = 0.012;
/** Glow color of the seams (the editor's orange). */
const PLAYER_CHARACTER_GEAR_GLOW = 0xff7a1a;

const scratchFrame = new THREE.Matrix4();
const scratchMatrix = new THREE.Matrix4();

/**
 * Steel gear plates on a character (gravity boots, climbing gloves): fitted in
 * the rest pose and parented to the bones, so they follow every move. They own
 * their geometry and materials and start hidden.
 */
export class PlayerCharacterGearPlates {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly geometries: THREE.BufferGeometry[];
  private readonly materials: Record<PlayerCharacterGearPlate['material'], THREE.MeshStandardMaterial>;

  /**
   * Fits the gear to a rig in its rest pose (hidden until shown).
   *
   * @param rig Character rig, freshly built.
   * @param tag Flags the plates like the rest of the character.
   * @param kit Plates and where they sit.
   */
  constructor(rig: PlayerCharacterRig, tag: (object: THREE.Object3D) => void, kit: PlayerCharacterGearKit) {
    this.geometries = kit.plates.map(
      (plate) => new RoundedBoxGeometry(...plate.size, 2, PLAYER_CHARACTER_GEAR_ROUNDING),
    );
    this.materials = {
      steel: new THREE.MeshStandardMaterial({ color: 0xb4bcc6, metalness: 0.75, roughness: 0.3 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.6, roughness: 0.45 }),
      glow: new THREE.MeshStandardMaterial({
        color: PLAYER_CHARACTER_GEAR_GLOW,
        emissive: PLAYER_CHARACTER_GEAR_GLOW,
        emissiveIntensity: 1.4,
      }),
    };
    rig.root.updateMatrixWorld(true);
    kit.sides.forEach((side) => this.fit(rig, side, kit, tag));
    this.setVisible(false);
  }

  /**
   * Shows or hides the gear.
   *
   * @param visible Whether the gear is worn.
   */
  setVisible(visible: boolean): void {
    this.meshes.forEach((mesh) => (mesh.visible = visible));
  }

  /**
   * Returns whether the gear is shown.
   *
   * @returns Visible state.
   */
  isVisible(): boolean {
    return this.meshes[0]?.visible ?? false;
  }

  /** Takes the gear off the rig and frees its geometry and materials. */
  dispose(): void {
    this.meshes.splice(0).forEach((mesh) => mesh.removeFromParent());
    this.geometries.forEach((geometry) => geometry.dispose());
    Object.values(this.materials).forEach((material) => material.dispose());
  }

  /**
   * Fits one side's plates.
   *
   * @param rig Character rig in its rest pose.
   * @param side Side of the body.
   * @param kit Plates and where they sit.
   * @param tag Flags the plates like the rest of the character.
   */
  private fit(
    rig: PlayerCharacterRig,
    side: PlayerCharacterGearSide,
    kit: PlayerCharacterGearKit,
    tag: (object: THREE.Object3D) => void,
  ): void {
    const end = rig.bones.get(side.end);
    const limb = rig.bones.get(side.limb);
    if (!end || !limb) return;
    kit.frame(rig, side, end, scratchFrame);
    kit.plates.forEach((plate, index) => {
      const mesh = new THREE.Mesh(this.geometries[index], this.materials[plate.material]);
      mesh.position.set(...plate.at);
      mesh.updateMatrix();
      mesh.matrix.premultiply(scratchFrame);
      this.attach(rig.root, plate.bone === 'end' ? end : limb, mesh);
      tag(mesh);
      this.meshes.push(mesh);
    });
  }

  /**
   * Parents a plate placed in the rig root's space (its matrix) to a bone,
   * keeping where it is.
   *
   * @param root Rig root.
   * @param bone Bone to ride on.
   * @param mesh Plate.
   */
  private attach(root: THREE.Object3D, bone: THREE.Bone, mesh: THREE.Mesh): void {
    mesh.frustumCulled = false;
    scratchMatrix.copy(bone.matrixWorld).invert().multiply(root.matrixWorld).multiply(mesh.matrix);
    scratchMatrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    bone.add(mesh);
  }
}
