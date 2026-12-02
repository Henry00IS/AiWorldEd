import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import { VrHandFingers } from './vr_hand_fingers.js';
import { vrHandPalmNormal } from './vr_hand_gestures.js';
import { VR_HAND_MIDDLE_PROXIMAL, VR_HAND_WRIST } from './vr_hand_joints.js';
import type { VrHandPose } from './vr_hand_pose.js';
import { VrHandPalm } from './vr_hand_palm.js';
import { VR_HAND_FOREARM_LENGTH, VR_HAND_UPPER_ARM_LENGTH, vrHandElbow, vrHandForearmAxis } from './vr_hand_forearm.js';
import { vrHandSleeveGeometry, vrHandUpperSleeveGeometry, vrHandWristGeometry } from './vr_hand_forearm_geometry.js';
import { vrHandSleeveNormalMap } from './vr_hand_sleeve_texture.js';
import { VrHandWristSkin, type VrHandWristFrame } from './vr_hand_wrist_skin.js';

/**
 * Wrist and forearm stub behind the palm (meters): length, half-width,
 * half-thickness.
 */
const VR_HAND_WRIST_LENGTH = 0.048;
const VR_HAND_WRIST_WIDE = 0.026;
const VR_HAND_WRIST_THICK = 0.018;

/** How far the wrist reaches into the palm's heel (hides its open end). */
const VR_HAND_WRIST_TUCK = 0.02;

/** Sleeve over the forearm, its hem this far behind the wrist joint. */
const VR_HAND_SLEEVE_START = 0.02;
const VR_HAND_SLEEVE_LENGTH = 0.2;

/** How far the upper sleeve's elbow cap reaches over the forearm sleeve's end. */
const VR_HAND_ELBOW_OVERLAP = 0.045;

/** How far short of the elbow the forearm sleeve ends (inside the elbow cap). */
const VR_HAND_SLEEVE_ELBOW_GAP = 0.01;

/** Upper sleeve: round, its radius scale on the wrist half-width. */
const VR_HAND_UPPER_GIRTH = 1;
const VR_HAND_UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Sleeve cloth: a dark blue knit, matte, with a soft fabric sheen at grazing
 * angles.
 */
const VR_HAND_SLEEVE_COLOR = 0x2c3646;
const VR_HAND_SLEEVE_ROUGHNESS = 0.88;
const VR_HAND_SLEEVE_SHEEN = 0x8ea4c8;
const VR_HAND_SLEEVE_NORMAL_SCALE = 0.35;

/** View distances where the sleeve cloth starts and finishes fading in (meters). */
const VR_HAND_SLEEVE_FADE_NEAR = 0.12;
const VR_HAND_SLEEVE_FADE_FAR = 0.32;

/** Skin: slightly glossy with a warm glow standing in for light under the skin. */
const VR_HAND_SKIN_ROUGHNESS = 0.52;
const VR_HAND_SKIN_GLOW = 0x5a2412;
const VR_HAND_SKIN_GLOW_INTENSITY = 0.18;

/** Nails: paler and shinier than the skin. */
const VR_HAND_NAIL_COLOR = 0xf0c4b4;
const VR_HAND_NAIL_ROUGHNESS = 0.28;

/**
 * Builds a skin material.
 *
 * @param color Base color.
 * @param hasVertexColors Whether it reads vertex colors.
 * @returns Material.
 */
function vrHandSkinMaterial(color: number, hasVertexColors: boolean): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: VR_HAND_SKIN_ROUGHNESS,
    metalness: 0,
    emissive: VR_HAND_SKIN_GLOW,
    emissiveIntensity: VR_HAND_SKIN_GLOW_INTENSITY,
    vertexColors: hasVertexColors,
  });
}

/**
 * Builds the sleeve cloth material (seen from inside at the hem too).
 *
 * @param isNearFading Whether the cloth fades out close to the eyes (the upper
 *   sleeve, which passes right by the headset).
 * @returns Material.
 */
function vrHandSleeveMaterial(isNearFading: boolean): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color: VR_HAND_SLEEVE_COLOR,
    roughness: VR_HAND_SLEEVE_ROUGHNESS,
    metalness: 0,
    sheen: 1,
    sheenRoughness: 0.55,
    sheenColor: VR_HAND_SLEEVE_SHEEN,
    normalMap: vrHandSleeveNormalMap(),
    normalScale: new THREE.Vector2(VR_HAND_SLEEVE_NORMAL_SCALE, VR_HAND_SLEEVE_NORMAL_SCALE),
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: isNearFading,
  });
  if (isNearFading) material.onBeforeCompile = vrHandSleeveNearFade;
  return material;
}

/**
 * Makes the sleeve cloth dissolve close to the eyes (an arm passing right by
 * the headset reads as a huge dark shape): a smooth fade by view distance.
 *
 * @param shader Shader about to compile.
 */
export function vrHandSleeveNearFade(shader: { fragmentShader: string }): void {
  const fade = `diffuseColor.a *= smoothstep(${VR_HAND_SLEEVE_FADE_NEAR.toFixed(3)}, ${VR_HAND_SLEEVE_FADE_FAR.toFixed(3)}, length(vViewPosition));`;
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <alphahash_fragment>',
    `${fade}\n#include <alphahash_fragment>`,
  );
}

/**
 * Builds the wrist piece's frame record, sized like the wrist.
 *
 * @param origin Wrist joint vector the view keeps current.
 * @returns Frame.
 */
function vrHandWristFrameNew(origin: THREE.Vector3): VrHandWristFrame {
  return {
    origin,
    hand: new THREE.Matrix4(),
    forearm: new THREE.Matrix4(),
    offset: VR_HAND_WRIST_LENGTH / 2 - VR_HAND_WRIST_TUCK,
    size: new THREE.Vector3(VR_HAND_WRIST_WIDE, VR_HAND_WRIST_LENGTH, VR_HAND_WRIST_THICK),
  };
}

/**
 * Draws a hand from its tracked pose as one continuous body: a palm shell,
 * smooth finger tubes with rounded tips and nails, the wrist and a sleeve. Five
 * draws per hand, rebuilt each frame without allocating. Fingertips can glow
 * orange (a key or widget under them).
 */
export class VrHandView {
  private readonly group = new THREE.Group();
  private readonly fingers: VrHandFingers;
  private readonly palm: VrHandPalm;
  private readonly wrist: THREE.Mesh;
  private readonly sleeve: THREE.Mesh;
  private readonly upperSleeve: THREE.Mesh;
  private readonly skin = new THREE.Color(VR_THEME.skin);
  private readonly glow = new THREE.Color(VR_THEME.accent);
  private readonly origin = new THREE.Vector3();
  private readonly along = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private readonly across = new THREE.Vector3();
  private readonly elbow = new THREE.Vector3();
  private readonly handAlong = new THREE.Vector3();
  private readonly forearm = new THREE.Vector3();
  private readonly palmBack = new THREE.Vector3();
  private readonly upper = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly wristSkin: VrHandWristSkin;
  private readonly wristFrame: VrHandWristFrame;

  /**
   * Creates the meshes and adds them to the scene.
   *
   * @param layer Helper layer.
   * @param handedness Which hand.
   */
  constructor(
    private readonly layer: PlayerHelperLayer,
    private readonly handedness: VrHandedness = 'right',
  ) {
    const nail = new THREE.MeshStandardMaterial({ color: VR_HAND_NAIL_COLOR, roughness: VR_HAND_NAIL_ROUGHNESS });
    this.fingers = new VrHandFingers(handedness, vrHandSkinMaterial(0xffffff, true), nail, this.skin);
    const skin = vrHandSkinMaterial(VR_THEME.skin, false);
    this.palm = new VrHandPalm(skin);
    this.wrist = new THREE.Mesh(vrHandWristGeometry(), vrHandSkinMaterial(VR_THEME.skin, true));
    this.wrist.frustumCulled = false;
    this.wristSkin = new VrHandWristSkin(this.wrist.geometry);
    this.wristFrame = vrHandWristFrameNew(this.origin);
    this.sleeve = new THREE.Mesh(vrHandSleeveGeometry(), vrHandSleeveMaterial(false));
    this.upperSleeve = new THREE.Mesh(vrHandUpperSleeveGeometry(), vrHandSleeveMaterial(true));
    this.group.name = 'VR Hand';
    this.group.add(this.fingers.skin, this.fingers.nails, this.palm.mesh, this.wrist, this.sleeve, this.upperSleeve);
    this.group.visible = false;
    layer.helperAdd(this.group);
  }

  /**
   * Places the meshes on this frame's pose.
   *
   * @param pose Hand pose (hidden when not valid).
   * @param shoulder Estimated shoulder joint (world), or null to run the
   *   forearm straight back from the hand.
   */
  update(pose: VrHandPose, shoulder: THREE.Vector3 | null = null): void {
    this.group.visible = pose.isValid();
    if (!this.group.visible) return;
    this.fingers.update(pose);
    this.palm.update(pose);
    this.forearmPlace(pose, shoulder);
  }

  /**
   * Lights a fingertip.
   *
   * @param tip Finger, thumb first.
   * @param isLit Whether it glows.
   */
  tipLight(tip: number, isLit: boolean): void {
    this.fingers.tipColor(tip, isLit ? this.glow : this.skin);
  }

  /**
   * Places the wrist and the sleeve behind the palm, along the forearm: toward
   * the elbow of an arm reaching from the shoulder, bent no further from the
   * hand than a wrist bends.
   *
   * @param pose Hand pose.
   * @param shoulder Shoulder joint, or null.
   */
  private forearmPlace(pose: VrHandPose, shoulder: THREE.Vector3 | null): void {
    pose.copyJointTo(VR_HAND_WRIST, this.origin);
    pose.copyJointTo(VR_HAND_MIDDLE_PROXIMAL, this.handAlong).sub(this.origin).normalize().negate();
    vrHandPalmNormal(pose, this.handedness, this.palmBack).negate();
    this.forearm.copy(this.handAlong);
    if (shoulder)
      vrHandForearmAxis(this.handAlong, this.origin, vrHandElbow(shoulder, this.origin, this.elbow), this.forearm);
    this.basisAlong(this.handAlong);
    this.wristFrame.hand.copy(this.basis);
    this.basisAlong(this.forearm);
    this.wristFrame.forearm.copy(this.basis);
    this.wristSkin.update(this.wristFrame);
    const sleeve = shoulder
      ? VR_HAND_FOREARM_LENGTH - VR_HAND_SLEEVE_START - VR_HAND_SLEEVE_ELBOW_GAP
      : VR_HAND_SLEEVE_LENGTH;
    this.segmentPlace(this.sleeve, VR_HAND_SLEEVE_START + sleeve / 2, sleeve, 1);
    this.upperArmPlace(shoulder);
  }

  /**
   * Sets the forearm frame: along a direction, its back facing the back of the
   * hand.
   *
   * @param direction Unit direction from the wrist toward the elbow.
   */
  private basisAlong(direction: THREE.Vector3): void {
    this.along.copy(direction);
    this.across.crossVectors(this.along, this.palmBack).normalize();
    this.back.crossVectors(this.across, this.along);
    this.basis.makeBasis(this.across, this.along, this.back);
  }

  /**
   * Runs the upper sleeve from the end of the drawn forearm all the way to the
   * shoulder (hidden without a shoulder).
   *
   * @param shoulder Shoulder joint, or null.
   */
  private upperArmPlace(shoulder: THREE.Vector3 | null): void {
    this.upperSleeve.visible = shoulder !== null;
    if (!shoulder) return;
    this.elbow.copy(this.origin).addScaledVector(this.along, VR_HAND_FOREARM_LENGTH - VR_HAND_ELBOW_OVERLAP);
    this.upper.subVectors(shoulder, this.elbow);
    const length = Math.max(this.upper.length(), VR_HAND_UPPER_ARM_LENGTH / 3);
    this.upper.normalize();
    this.upperSleeve.quaternion.setFromUnitVectors(VR_HAND_UP_AXIS, this.upper);
    this.upperSleeve.position.copy(this.elbow).addScaledVector(this.upper, length / 2);
    const radius = VR_HAND_WRIST_WIDE * VR_HAND_UPPER_GIRTH;
    this.upperSleeve.scale.set(radius, length, radius);
  }

  /**
   * Puts a forearm piece behind the wrist.
   *
   * @param mesh Piece (a unit cylinder along +Y).
   * @param offset Distance of its middle behind the wrist joint.
   * @param length Length.
   * @param girth Scale on the wrist's half-axes.
   */
  private segmentPlace(mesh: THREE.Mesh, offset: number, length: number, girth: number): void {
    mesh.quaternion.setFromRotationMatrix(this.basis);
    mesh.position.copy(this.origin).addScaledVector(this.along, offset);
    mesh.scale.set(VR_HAND_WRIST_WIDE * girth, length, VR_HAND_WRIST_THICK * girth);
  }

  /** Removes the meshes. */
  dispose(): void {
    this.layer.helperRemove(this.group);
    for (const mesh of [
      this.fingers.skin,
      this.fingers.nails,
      this.palm.mesh,
      this.wrist,
      this.sleeve,
      this.upperSleeve,
    ]) {
      (mesh.material as THREE.Material).dispose();
    }
    this.fingers.dispose();
    this.palm.dispose();
    this.wrist.geometry.dispose();
    for (const cloth of [this.sleeve, this.upperSleeve]) {
      cloth.geometry.dispose();
      if (cloth.material instanceof THREE.MeshPhysicalMaterial) cloth.material.normalMap?.dispose();
    }
  }
}
