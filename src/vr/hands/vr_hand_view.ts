import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import { VrHandFingers } from './vr_hand_fingers.js';
import { vrHandPalmNormal } from './vr_hand_gestures.js';
import { VR_HAND_MIDDLE_PROXIMAL, VR_HAND_WRIST } from './vr_hand_joints.js';
import type { VrHandPose } from './vr_hand_pose.js';
import { VrHandPalm } from './vr_hand_palm.js';
import { vrHandSleeveGeometry, vrHandWristGeometry } from './vr_hand_forearm_geometry.js';
import { vrHandSleeveNormalMap } from './vr_hand_sleeve_texture.js';

/**
 * Wrist and forearm stub behind the palm (meters): length, half-width,
 * half-thickness.
 */
const VR_HAND_WRIST_LENGTH = 0.075;
const VR_HAND_WRIST_WIDE = 0.026;
const VR_HAND_WRIST_THICK = 0.018;

/** How far the wrist reaches into the palm's heel (hides its open end). */
const VR_HAND_WRIST_TUCK = 0.016;

/** Sleeve over the forearm, its hem this far behind the wrist joint. */
const VR_HAND_SLEEVE_START = 0.035;
const VR_HAND_SLEEVE_LENGTH = 0.15;

/**
 * Sleeve cloth: a dark blue knit, matte, with a soft fabric sheen at grazing
 * angles.
 */
const VR_HAND_SLEEVE_COLOR = 0x2c3646;
const VR_HAND_SLEEVE_ROUGHNESS = 0.88;
const VR_HAND_SLEEVE_SHEEN = 0x8ea4c8;
const VR_HAND_SLEEVE_NORMAL_SCALE = 0.35;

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
 * @returns Material.
 */
function vrHandSleeveMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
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
  });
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
  private readonly skin = new THREE.Color(VR_THEME.skin);
  private readonly glow = new THREE.Color(VR_THEME.accent);
  private readonly origin = new THREE.Vector3();
  private readonly along = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private readonly across = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();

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
    this.sleeve = new THREE.Mesh(vrHandSleeveGeometry(), vrHandSleeveMaterial());
    this.group.name = 'VR Hand';
    this.group.add(this.fingers.skin, this.fingers.nails, this.palm.mesh, this.wrist, this.sleeve);
    this.group.visible = false;
    layer.helperAdd(this.group);
  }

  /**
   * Places the meshes on this frame's pose.
   *
   * @param pose Hand pose (hidden when not valid).
   */
  update(pose: VrHandPose): void {
    this.group.visible = pose.isValid();
    if (!this.group.visible) return;
    this.fingers.update(pose);
    this.palm.update(pose);
    this.forearmPlace(pose);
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
   * Places the wrist and the sleeve behind the palm, along the forearm.
   *
   * @param pose Hand pose.
   */
  private forearmPlace(pose: VrHandPose): void {
    pose.copyJointTo(VR_HAND_WRIST, this.origin);
    pose.copyJointTo(VR_HAND_MIDDLE_PROXIMAL, this.along).sub(this.origin).normalize().negate();
    vrHandPalmNormal(pose, this.handedness, this.back).negate();
    this.across.crossVectors(this.along, this.back).normalize();
    this.back.crossVectors(this.across, this.along);
    this.basis.makeBasis(this.across, this.along, this.back);
    this.segmentPlace(this.wrist, VR_HAND_WRIST_LENGTH / 2 - VR_HAND_WRIST_TUCK, VR_HAND_WRIST_LENGTH, 1);
    this.segmentPlace(this.sleeve, VR_HAND_SLEEVE_START + VR_HAND_SLEEVE_LENGTH / 2, VR_HAND_SLEEVE_LENGTH, 1);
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
    for (const mesh of [this.fingers.skin, this.fingers.nails, this.palm.mesh, this.wrist, this.sleeve]) {
      (mesh.material as THREE.Material).dispose();
    }
    this.fingers.dispose();
    this.palm.dispose();
    this.wrist.geometry.dispose();
    this.sleeve.geometry.dispose();
    if (this.sleeve.material instanceof THREE.MeshPhysicalMaterial) this.sleeve.material.normalMap?.dispose();
  }
}
