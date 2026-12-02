import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import { VR_HAND_BONE_COUNT, VR_HAND_JOINT_COUNT, VR_HAND_JOINT_PARENTS, VR_HAND_TIPS } from './vr_hand_joints.js';
import type { VrHandPose } from './vr_hand_pose.js';
import { VrHandPalm } from './vr_hand_palm.js';

/** Joints inside the palm, whose spheres would only bulge through it. */
const VR_HAND_INNER_JOINTS: ReadonlySet<number> = new Set([0, 1, 5, 10, 15, 20]);

/** Joints whose bone (from the parent) runs inside the palm. */
const VR_HAND_INNER_BONES: ReadonlySet<number> = new Set([1, 5, 6, 10, 11, 15, 16, 20, 21]);

/** Finger bones taper toward the tip: top radius as a share of the base. */
const VR_HAND_BONE_TAPER = 0.86;

/** Sleeve cuff behind the wrist (meters). */
const VR_HAND_CUFF_LENGTH = 0.04;
const VR_HAND_CUFF_RADIUS = 0.025;

/** Zero matrix that hides an instance. */
const VR_HAND_HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Bone thickness relative to the smaller joint radius. */
const VR_HAND_BONE_RADIUS_SCALE = 1;

/** The +Y axis the bone cylinder is built along. */
const VR_HAND_BONE_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Draws a hand from its pose: a sphere per joint and a capsule-like cylinder
 * per bone, two instanced draws per hand. Fingertips can glow orange (a key or
 * widget under them).
 */
export class VrHandView {
  private readonly joints: THREE.InstancedMesh;
  private readonly bones: THREE.InstancedMesh;
  private readonly group = new THREE.Group();
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly parent = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly direction = new THREE.Vector3();
  private readonly skin = new THREE.Color(VR_THEME.skin);
  private readonly glow = new THREE.Color(VR_THEME.accent);
  private readonly palm: VrHandPalm;
  private readonly cuff: THREE.Mesh;

  /**
   * Creates the meshes and adds them to the scene.
   *
   * @param layer Helper layer.
   */
  constructor(private readonly layer: PlayerHelperLayer) {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.0 });
    this.joints = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), material, VR_HAND_JOINT_COUNT);
    const bone = new THREE.CylinderGeometry(VR_HAND_BONE_TAPER, 1, 1, 12, 1, true);
    this.bones = new THREE.InstancedMesh(bone, material, VR_HAND_BONE_COUNT);
    this.palm = new VrHandPalm(new THREE.MeshStandardMaterial({ color: VR_THEME.skin, roughness: 0.62 }));
    this.cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(VR_HAND_CUFF_RADIUS, VR_HAND_CUFF_RADIUS * 1.12, VR_HAND_CUFF_LENGTH, 16, 1),
      new THREE.MeshStandardMaterial({ color: 0x1f2633, roughness: 0.9 }),
    );
    [this.joints, this.bones].forEach((mesh) => {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    });
    for (let index = 0; index < VR_HAND_JOINT_COUNT; index++) this.joints.setColorAt(index, this.skin);
    for (let index = 0; index < VR_HAND_BONE_COUNT; index++) this.bones.setColorAt(index, this.skin);
    this.group.name = 'VR Hand';
    this.group.add(this.joints, this.bones, this.palm.mesh, this.cuff);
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
    for (let joint = 0; joint < VR_HAND_JOINT_COUNT; joint++) this.jointPlace(pose, joint);
    for (let joint = 1; joint < VR_HAND_JOINT_COUNT; joint++) this.bonePlace(pose, joint);
    this.palm.update(pose);
    this.cuffPlace(pose);
    this.joints.instanceMatrix.needsUpdate = true;
    this.bones.instanceMatrix.needsUpdate = true;
  }

  /**
   * Lights a fingertip.
   *
   * @param tip Finger, thumb first.
   * @param isLit Whether it glows.
   */
  tipLight(tip: number, isLit: boolean): void {
    const joint = VR_HAND_TIPS[tip];
    if (joint === undefined || !this.joints.instanceColor) return;
    this.joints.setColorAt(joint, isLit ? this.glow : this.skin);
    this.joints.instanceColor.needsUpdate = true;
  }

  /**
   * Places one joint sphere.
   *
   * @param pose Pose.
   * @param joint Joint index.
   */
  private jointPlace(pose: VrHandPose, joint: number): void {
    if (VR_HAND_INNER_JOINTS.has(joint)) return void this.joints.setMatrixAt(joint, VR_HAND_HIDDEN);
    const radius = pose.radii[joint] ?? 0;
    pose.copyJointTo(joint, this.position);
    this.matrix.makeScale(radius, radius, radius).setPosition(this.position);
    this.joints.setMatrixAt(joint, this.matrix);
  }

  /**
   * Places the bone from a joint's parent to the joint.
   *
   * @param pose Pose.
   * @param joint Joint index (its bone is joint - 1).
   */
  private bonePlace(pose: VrHandPose, joint: number): void {
    if (VR_HAND_INNER_BONES.has(joint)) return void this.bones.setMatrixAt(joint - 1, VR_HAND_HIDDEN);
    const parentIndex = VR_HAND_JOINT_PARENTS[joint] ?? 0;
    pose.copyJointTo(joint, this.position);
    pose.copyJointTo(parentIndex, this.parent);
    this.direction.subVectors(this.position, this.parent);
    const length = this.direction.length();
    const radius = (pose.radii[parentIndex] ?? 0) * VR_HAND_BONE_RADIUS_SCALE;
    if (length > 1e-5) this.quaternion.setFromUnitVectors(VR_HAND_BONE_AXIS, this.direction.divideScalar(length));
    this.scale.set(radius, length, radius);
    this.position.add(this.parent).multiplyScalar(0.5);
    this.matrix.compose(this.position, this.quaternion, this.scale);
    this.bones.setMatrixAt(joint - 1, this.matrix);
  }

  /**
   * Places the sleeve cuff behind the wrist, along the forearm.
   *
   * @param pose Hand pose.
   */
  private cuffPlace(pose: VrHandPose): void {
    pose.copyJointTo(0, this.parent);
    pose.copyJointTo(11, this.direction).sub(this.parent);
    const length = this.direction.length();
    if (length < 1e-5) return;
    this.direction.divideScalar(-length);
    this.quaternion.setFromUnitVectors(VR_HAND_BONE_AXIS, this.direction);
    this.position.copy(this.parent).addScaledVector(this.direction, VR_HAND_CUFF_LENGTH / 2 + 0.008);
    this.cuff.position.copy(this.position);
    this.cuff.quaternion.copy(this.quaternion);
  }

  /** Removes the meshes. */
  dispose(): void {
    this.layer.helperRemove(this.group);
    this.joints.geometry.dispose();
    this.bones.geometry.dispose();
    (this.joints.material as THREE.Material).dispose();
    (this.palm.mesh.material as THREE.Material).dispose();
    this.palm.dispose();
    this.cuff.geometry.dispose();
    (this.cuff.material as THREE.Material).dispose();
    this.joints.dispose();
    this.bones.dispose();
  }
}
