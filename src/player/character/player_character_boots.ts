import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PLAYER_CHARACTER_BONE, type PlayerCharacterBoneId } from './player_character_bone_ids.js';
import type { PlayerCharacterRig } from './player_character_rig.js';

/**
 * One plate of a boot: size and center (meters, under the ankle, +Z ahead),
 * look and the bone it rides on.
 */
interface PlayerCharacterBootPart {
  size: readonly [number, number, number];
  at: readonly [number, number, number];
  material: 'steel' | 'dark' | 'glow';
  bone: 'foot' | 'shin';
}

/**
 * The boot plates: a thick dark sole with a glowing seam, a steel shell over
 * the foot with a rounded toe cap, and a steel shaft up the shin closed by a
 * dark strap and a glowing cuff.
 */
const PLAYER_CHARACTER_BOOT_PARTS: readonly PlayerCharacterBootPart[] = [
  { size: [0.15, 0.04, 0.33], at: [0, 0.02, 0.065], material: 'dark', bone: 'foot' },
  { size: [0.156, 0.012, 0.31], at: [0, 0.044, 0.065], material: 'glow', bone: 'foot' },
  { size: [0.14, 0.09, 0.26], at: [0, 0.09, 0.07], material: 'steel', bone: 'foot' },
  { size: [0.146, 0.075, 0.1], at: [0, 0.075, 0.18], material: 'steel', bone: 'foot' },
  { size: [0.15, 0.07, 0.045], at: [0, 0.06, -0.085], material: 'dark', bone: 'foot' },
  { size: [0.15, 0.2, 0.15], at: [0, 0.21, -0.005], material: 'steel', bone: 'shin' },
  { size: [0.156, 0.03, 0.156], at: [0, 0.16, -0.005], material: 'dark', bone: 'shin' },
  { size: [0.162, 0.035, 0.162], at: [0, 0.3, -0.005], material: 'glow', bone: 'shin' },
];
/** Rounding of the plates' edges. */
const PLAYER_CHARACTER_BOOT_ROUNDING = 0.012;
/** How far the boot sits out from the ankle bone, toward the outside. */
const PLAYER_CHARACTER_BOOT_OUTSET = 0.01;
/** Glow color of the seams (the editor's orange). */
const PLAYER_CHARACTER_BOOT_GLOW = 0xff7a1a;

/** Bones a side's plates ride on. */
const PLAYER_CHARACTER_BOOT_SIDES: readonly {
  sign: number;
  foot: PlayerCharacterBoneId;
  shin: PlayerCharacterBoneId;
}[] = [
  { sign: 1, foot: PLAYER_CHARACTER_BONE.footLeft, shin: PLAYER_CHARACTER_BONE.lowerLegLeft },
  { sign: -1, foot: PLAYER_CHARACTER_BONE.footRight, shin: PLAYER_CHARACTER_BONE.lowerLegRight },
];

const scratchAnchor = new THREE.Vector3();
const scratchMatrix = new THREE.Matrix4();

/**
 * Metal gravity boots on a character: steel plates fitted around the feet in
 * the rest pose and parented to the foot and shin bones, so they follow every
 * step. They own their geometry and materials.
 */
export class PlayerCharacterBoots {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly geometries: THREE.BufferGeometry[];
  private readonly materials: Record<PlayerCharacterBootPart['material'], THREE.MeshStandardMaterial>;

  /**
   * Fits the boots to a rig in its rest pose (hidden until shown).
   *
   * @param rig Character rig, freshly built.
   * @param tag Flags the plates like the rest of the character.
   */
  constructor(rig: PlayerCharacterRig, tag: (object: THREE.Object3D) => void) {
    this.geometries = PLAYER_CHARACTER_BOOT_PARTS.map(
      (part) => new RoundedBoxGeometry(...part.size, 2, PLAYER_CHARACTER_BOOT_ROUNDING),
    );
    this.materials = {
      steel: new THREE.MeshStandardMaterial({ color: 0xb4bcc6, metalness: 0.75, roughness: 0.3 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.6, roughness: 0.45 }),
      glow: new THREE.MeshStandardMaterial({
        color: PLAYER_CHARACTER_BOOT_GLOW,
        emissive: PLAYER_CHARACTER_BOOT_GLOW,
        emissiveIntensity: 1.4,
      }),
    };
    rig.root.updateMatrixWorld(true);
    PLAYER_CHARACTER_BOOT_SIDES.forEach((side) => this.fit(rig, side.sign, side.foot, side.shin, tag));
    this.setVisible(false);
  }

  /**
   * Shows or hides the boots.
   *
   * @param visible Whether the boots are worn.
   */
  setVisible(visible: boolean): void {
    this.meshes.forEach((mesh) => (mesh.visible = visible));
  }

  /**
   * Returns whether the boots are shown.
   *
   * @returns Visible state.
   */
  isVisible(): boolean {
    return this.meshes[0]?.visible ?? false;
  }

  /** Takes the boots off the rig and frees their geometry and materials. */
  dispose(): void {
    this.meshes.splice(0).forEach((mesh) => mesh.removeFromParent());
    this.geometries.forEach((geometry) => geometry.dispose());
    Object.values(this.materials).forEach((material) => material.dispose());
  }

  /**
   * Fits one boot under an ankle.
   *
   * @param rig Character rig in its rest pose.
   * @param sign 1 for the left foot (+X), -1 for the right.
   * @param footId Foot bone.
   * @param shinId Lower leg bone.
   * @param tag Flags the plates like the rest of the character.
   */
  private fit(
    rig: PlayerCharacterRig,
    sign: number,
    footId: PlayerCharacterBoneId,
    shinId: PlayerCharacterBoneId,
    tag: (object: THREE.Object3D) => void,
  ): void {
    const foot = rig.bones.get(footId);
    const shin = rig.bones.get(shinId);
    if (!foot || !shin) return;
    rig.root.worldToLocal(foot.getWorldPosition(scratchAnchor));
    scratchAnchor.set(scratchAnchor.x + sign * PLAYER_CHARACTER_BOOT_OUTSET, 0, scratchAnchor.z);
    PLAYER_CHARACTER_BOOT_PARTS.forEach((part, index) => {
      const mesh = new THREE.Mesh(this.geometries[index], this.materials[part.material]);
      mesh.position.set(...part.at).add(scratchAnchor);
      this.attach(rig.root, part.bone === 'foot' ? foot : shin, mesh);
      tag(mesh);
      this.meshes.push(mesh);
    });
  }

  /**
   * Parents a plate placed in the rig root's space to a bone, keeping where it
   * is.
   *
   * @param root Rig root.
   * @param bone Bone to ride on.
   * @param mesh Plate.
   */
  private attach(root: THREE.Object3D, bone: THREE.Bone, mesh: THREE.Mesh): void {
    mesh.frustumCulled = false;
    mesh.updateMatrix();
    scratchMatrix.copy(bone.matrixWorld).invert().multiply(root.matrixWorld).multiply(mesh.matrix);
    scratchMatrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    bone.add(mesh);
  }
}
