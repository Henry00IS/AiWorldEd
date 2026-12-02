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
import { vrHandSkinMaterial, vrHandSleeveMaterial } from './vr_hand_materials.js';
import { VR_LOOK_SKIN, vrLookShade } from '@/vr/look/vr_look_shade.js';
import { VR_HAND_LOCAL_EPSILON, VR_HAND_LOCAL_EPSILON_TRACKED, VrHandLocal } from './vr_hand_local.js';
import { VrHandTipGlow } from './vr_hand_tip_glow.js';
import { VrHandWristSkin, type VrHandWristFrame } from './vr_hand_wrist_skin.js';

/**
 * Wrist and forearm stub behind the palm (meters): length, half-width,
 * half-thickness.
 */
const VR_HAND_WRIST_LENGTH = 0.048;
const VR_HAND_WRIST_WIDE = 0.026;
const VR_HAND_WRIST_THICK = 0.0165;

/** How far the wrist reaches into the palm's heel (hides its open end). */
const VR_HAND_WRIST_TUCK = 0.02;

/**
 * Sleeve over the forearm, its hem this far behind the wrist joint, and how
 * long the short sleeve runs before it has dissolved.
 */
const VR_HAND_SLEEVE_START = 0.012;
const VR_HAND_SLEEVE_LENGTH = 0.16;

/** How far the upper sleeve's elbow cap reaches over the forearm sleeve's end. */
const VR_HAND_ELBOW_OVERLAP = 0.045;

/** How far short of the elbow the forearm sleeve ends (inside the elbow cap). */
const VR_HAND_SLEEVE_ELBOW_GAP = 0.01;

/**
 * Upper sleeve of the debug full arm: round, its radius scale on the wrist
 * half-width.
 */
const VR_HAND_UPPER_GIRTH = 1.15;
const VR_HAND_UP_AXIS = new THREE.Vector3(0, 1, 0);

/** Nails: paler and shinier than the skin. */
const VR_HAND_NAIL_COLOR = 0xf0c4b4;
const VR_HAND_NAIL_ROUGHNESS = 0.28;

/** Lit fingertip skin: a bright warm orange. */
const VR_HAND_TIP_LIT = 0xffa060;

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
 * smooth finger tubes with rounded tips and nails, the wrist and a short sleeve
 * that dissolves toward the elbow (a debug switch draws a guessed full arm
 * instead). Rebuilt each frame without allocating. Fingertips can glow orange
 * (a key or widget under them).
 */
export class VrHandView {
  private readonly group = new THREE.Group();
  private readonly handRoot = new THREE.Group();
  private readonly local = new VrHandLocal();
  private readonly inverse = new THREE.Matrix4();
  private readonly inverseTurn = new THREE.Matrix4();
  private readonly fingers: VrHandFingers;
  private readonly palm: VrHandPalm;
  private readonly wrist: THREE.Mesh;
  private readonly sleeve: THREE.Mesh;
  private readonly upperSleeve: THREE.Mesh;
  private readonly skin = new THREE.Color(VR_THEME.skin);
  private readonly glow = new THREE.Color(VR_HAND_TIP_LIT);
  private readonly tipGlow = new VrHandTipGlow(VR_THEME.accent);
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
    const nail = vrLookShade(
      new THREE.MeshStandardMaterial({ color: VR_HAND_NAIL_COLOR, roughness: VR_HAND_NAIL_ROUGHNESS }),
      VR_LOOK_SKIN,
    );
    this.fingers = new VrHandFingers(handedness, vrHandSkinMaterial(0xffffff, true), nail, this.skin);
    const skin = vrHandSkinMaterial(VR_THEME.skin, false);
    this.palm = new VrHandPalm(skin);
    this.wrist = new THREE.Mesh(vrHandWristGeometry(), vrHandSkinMaterial(VR_THEME.skin, true));
    this.wrist.frustumCulled = false;
    this.wristSkin = new VrHandWristSkin(this.wrist.geometry);
    this.wristFrame = vrHandWristFrameNew(new THREE.Vector3());
    this.sleeve = new THREE.Mesh(vrHandSleeveGeometry(), vrHandSleeveMaterial('back'));
    this.upperSleeve = new THREE.Mesh(vrHandUpperSleeveGeometry(), vrHandSleeveMaterial('near'));
    this.group.name = 'VR Hand';
    this.handRoot.name = 'VR Hand Frame';
    this.handRoot.matrixAutoUpdate = false;
    this.handRoot.add(this.fingers.skin, this.fingers.nails, this.palm.mesh, this.wrist, this.tipGlow.mesh);
    this.group.add(this.handRoot, this.sleeve, this.upperSleeve);
    this.group.visible = false;
    layer.helperAdd(this.group);
  }

  /**
   * Places the meshes on this frame's pose.
   *
   * @param pose Hand pose (hidden when not valid).
   * @param shoulder Estimated shoulder joint (world), or null to run the
   *   forearm straight back from the hand.
   * @param isFullArm Whether to draw the guessed full arm (debug).
   */
  update(pose: VrHandPose, shoulder: THREE.Vector3 | null = null, isFullArm = false): void {
    this.group.visible = pose.isValid();
    if (!this.group.visible) return;
    this.frameRead(pose);
    const epsilon = pose.source === 'tracked' ? VR_HAND_LOCAL_EPSILON_TRACKED : VR_HAND_LOCAL_EPSILON;
    if (this.local.read(pose, this.inverse, epsilon)) this.skinBuild();
    this.tipGlow.update(this.local.pose);
    this.forearmPlace(shoulder, isFullArm && shoulder !== null);
    this.upperArmPlace(isFullArm ? shoulder : null);
  }

  /**
   * Reads the hand's frame (wrist joint; across, back along the hand, back of
   * the hand) and carries the hand's skin with it.
   *
   * @param pose Hand pose.
   */
  private frameRead(pose: VrHandPose): void {
    pose.copyJointTo(VR_HAND_WRIST, this.origin);
    pose.copyJointTo(VR_HAND_MIDDLE_PROXIMAL, this.handAlong).sub(this.origin).normalize().negate();
    vrHandPalmNormal(pose, this.handedness, this.palmBack).negate();
    this.basisAlong(this.handAlong);
    this.inverseTurn.copy(this.basis).transpose();
    this.handRoot.matrix.copy(this.basis).setPosition(this.origin);
    this.handRoot.matrixWorldNeedsUpdate = true;
    this.inverse.copy(this.handRoot.matrix).invert();
  }

  /** Rebuilds the fingers and the palm in the hand's frame (fingers moved). */
  private skinBuild(): void {
    this.fingers.update(this.local.pose);
    this.palm.update(this.local.pose);
  }

  /**
   * Lights a fingertip.
   *
   * @param tip Finger, thumb first.
   * @param isLit Whether it glows.
   */
  tipLight(tip: number, isLit: boolean): void {
    if (this.tipGlow.isLit(tip) === isLit) return;
    this.tipGlow.set(tip, isLit);
    this.fingers.tipColor(tip, isLit ? this.glow : this.skin);
  }

  /**
   * Places the wrist and the sleeve behind the palm, along the forearm: toward
   * the elbow of an arm reaching from the shoulder, bent no further from the
   * hand than a wrist bends.
   *
   * The wrist bends in the hand's frame (its forearm frame relative to the
   * hand's), so it is only re-skinned when the wrist angle changes.
   *
   * @param shoulder Shoulder joint, or null.
   * @param isToElbow Whether the sleeve runs all the way to the elbow (full
   *   arm).
   */
  private forearmPlace(shoulder: THREE.Vector3 | null, isToElbow: boolean): void {
    this.forearm.copy(this.handAlong);
    if (shoulder)
      vrHandForearmAxis(this.handAlong, this.origin, vrHandElbow(shoulder, this.origin, this.elbow), this.forearm);
    this.basisAlong(this.forearm);
    this.wristFrame.forearm.multiplyMatrices(this.inverseTurn, this.basis);
    this.wristSkin.update(this.wristFrame);
    const sleeve = isToElbow
      ? VR_HAND_FOREARM_LENGTH - VR_HAND_SLEEVE_START - VR_HAND_SLEEVE_ELBOW_GAP
      : VR_HAND_SLEEVE_LENGTH;
    this.segmentPlace(this.sleeve, VR_HAND_SLEEVE_START + sleeve / 2, sleeve, 1);
  }

  /**
   * Sets the forearm frame: along a direction, its back facing the back of the
   * hand.
   *
   * @param direction Unit direction from the wrist toward the elbow.
   */
  private basisAlong(direction: THREE.Vector3): void {
    this.along.copy(direction);
    vrHandVectorNormalize(this.across.crossVectors(this.along, this.palmBack));
    this.back.crossVectors(this.across, this.along);
    vrHandBasisWrite(this.basis, this.across, this.along, this.back);
  }

  /**
   * Runs the debug full arm's upper sleeve from the end of the drawn forearm
   * all the way to the shoulder (hidden without one).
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
    this.tipGlow.dispose();
    for (const mesh of [this.wrist, this.sleeve, this.upperSleeve]) mesh.geometry.dispose();
  }
}

/**
 * Scales a vector to unit length in place (a zero vector stays zero), without
 * the calls that would box loose numbers.
 *
 * @param vector Vector.
 */
export function vrHandVectorNormalize(vector: THREE.Vector3): void {
  const length = Math.sqrt(vector.x * vector.x + vector.y * vector.y + vector.z * vector.z) || 1;
  vector.x /= length;
  vector.y /= length;
  vector.z /= length;
}

/**
 * Writes a rotation matrix from three axes (as `makeBasis`, but straight into
 * the elements so no loose numbers get boxed).
 *
 * @param matrix Destination.
 * @param x X axis.
 * @param y Y axis.
 * @param z Z axis.
 */
export function vrHandBasisWrite(matrix: THREE.Matrix4, x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3): void {
  const e = matrix.elements;
  e[0] = x.x;
  e[1] = x.y;
  e[2] = x.z;
  e[4] = y.x;
  e[5] = y.y;
  e[6] = y.z;
  e[8] = z.x;
  e[9] = z.y;
  e[10] = z.z;
  e[3] = e[7] = e[11] = e[12] = e[13] = e[14] = 0;
  e[15] = 1;
}
