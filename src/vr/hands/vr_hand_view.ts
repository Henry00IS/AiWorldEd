import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import { VR_HAND_BONE_COUNT, VR_HAND_JOINT_COUNT, VR_HAND_JOINT_PARENTS, VR_HAND_TIPS } from './vr_hand_joints.js';
import type { VrHandPose } from './vr_hand_pose.js';

/** Bone thickness relative to the smaller joint radius. */
const VR_HAND_BONE_RADIUS_SCALE = 0.85;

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

  /**
   * Creates the meshes and adds them to the scene.
   *
   * @param layer Helper layer.
   */
  constructor(private readonly layer: PlayerHelperLayer) {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.05 });
    this.joints = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), material, VR_HAND_JOINT_COUNT);
    this.bones = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10, 1), material, VR_HAND_BONE_COUNT);
    [this.joints, this.bones].forEach((mesh) => {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    });
    for (let index = 0; index < VR_HAND_JOINT_COUNT; index++) this.joints.setColorAt(index, this.skin);
    for (let index = 0; index < VR_HAND_BONE_COUNT; index++) this.bones.setColorAt(index, this.skin);
    this.group.name = 'VR Hand';
    this.group.add(this.joints, this.bones);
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
    const parentIndex = VR_HAND_JOINT_PARENTS[joint] ?? 0;
    pose.copyJointTo(joint, this.position);
    pose.copyJointTo(parentIndex, this.parent);
    this.direction.subVectors(this.position, this.parent);
    const length = this.direction.length();
    const radius = Math.min(pose.radii[joint] ?? 0, pose.radii[parentIndex] ?? 0) * VR_HAND_BONE_RADIUS_SCALE;
    if (length > 1e-5) this.quaternion.setFromUnitVectors(VR_HAND_BONE_AXIS, this.direction.divideScalar(length));
    this.scale.set(radius, length, radius);
    this.position.add(this.parent).multiplyScalar(0.5);
    this.matrix.compose(this.position, this.quaternion, this.scale);
    this.bones.setMatrixAt(joint - 1, this.matrix);
  }

  /** Removes the meshes. */
  dispose(): void {
    this.layer.helperRemove(this.group);
    this.joints.geometry.dispose();
    this.bones.geometry.dispose();
    (this.joints.material as THREE.Material).dispose();
    this.joints.dispose();
    this.bones.dispose();
  }
}
