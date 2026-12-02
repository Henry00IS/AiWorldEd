import * as THREE from 'three';
import { VR_HAND_MIDDLE_PROXIMAL, VR_HAND_WRIST } from './vr_hand_joints.js';
import type { VrHandPose } from './vr_hand_pose.js';

/**
 * Joints along the palm's rim after the thumb-side wrist corner: thumb base,
 * knuckles, pinky base.
 */
const VR_HAND_PALM_RIM: readonly number[] = [1, 2, 6, 11, 16, 21, 20];

/** Index and pinky knuckles (the palm's width). */
const VR_HAND_PALM_INDEX = 6;
const VR_HAND_PALM_PINKY = 21;

/** Rim points: thumb-side wrist corner, the rim joints, pinky-side wrist corner. */
const VR_HAND_PALM_RIM_COUNT = VR_HAND_PALM_RIM.length + 2;

/** Half the palm's thickness at its rim and at its middle (meters). */
const VR_HAND_PALM_RIM_HALF = 0.009;
const VR_HAND_PALM_CENTER_HALF = 0.014;

/** How far the wrist corners sit to each side of the wrist joint (meters). */
const VR_HAND_PALM_WRIST_HALF = 0.021;

/**
 * Builds the shell's triangles: a fan on each face around its middle point and
 * a band of quads around the rim. Vertex layout: rim on the back face, rim on
 * the front face, back middle, front middle.
 *
 * @param flip Reverse the winding (the hand is mirrored).
 * @returns Index list.
 */
function vrHandPalmIndices(flip: boolean): number[] {
  const n = VR_HAND_PALM_RIM_COUNT;
  const back = n * 2;
  const front = n * 2 + 1;
  const indices: number[] = [];
  const tri = (a: number, b: number, c: number): void => void (flip ? indices.push(a, c, b) : indices.push(a, b, c));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(back, j, i);
    tri(front, n + i, n + j);
    tri(i, j, n + j);
    tri(i, n + j, n + i);
  }
  return indices;
}

/**
 * The palm: a rounded shell spanned between the wrist, the thumb base and the
 * knuckles, rebuilt from the joints every frame (tracked or drawn hands), so
 * the fingers grow out of a hand instead of a bare joint skeleton.
 */
export class VrHandPalm {
  readonly mesh: THREE.Mesh;
  private readonly positions = new Float32Array((VR_HAND_PALM_RIM_COUNT * 2 + 2) * 3);
  private readonly attribute = new THREE.BufferAttribute(this.positions, 3);
  private readonly indicesForward = new THREE.Uint16BufferAttribute(vrHandPalmIndices(false), 1);
  private readonly indicesFlipped = new THREE.Uint16BufferAttribute(vrHandPalmIndices(true), 1);
  private readonly rim = Array.from({ length: VR_HAND_PALM_RIM_COUNT }, () => new THREE.Vector3());
  private readonly center = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly along = new THREE.Vector3();
  private readonly across = new THREE.Vector3();
  private readonly wrist = new THREE.Vector3();
  private readonly point = new THREE.Vector3();

  /** @param material Skin material (shared with the fingers). */
  constructor(material: THREE.Material) {
    const geometry = new THREE.BufferGeometry();
    this.attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.attribute);
    geometry.setIndex(this.indicesForward);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'VR Palm';
  }

  /**
   * Rebuilds the shell from a pose.
   *
   * @param pose Hand pose (valid).
   */
  update(pose: VrHandPose): void {
    this.frameRead(pose);
    this.rimRead(pose);
    const n = VR_HAND_PALM_RIM_COUNT;
    for (let i = 0; i < n; i++) {
      const rimPoint = this.rim[i] ?? this.center;
      this.point
        .copy(rimPoint)
        .addScaledVector(this.normal, -VR_HAND_PALM_RIM_HALF)
        .toArray(this.positions, i * 3);
      this.point
        .copy(rimPoint)
        .addScaledVector(this.normal, VR_HAND_PALM_RIM_HALF)
        .toArray(this.positions, (n + i) * 3);
    }
    this.point
      .copy(this.center)
      .addScaledVector(this.normal, -VR_HAND_PALM_CENTER_HALF)
      .toArray(this.positions, n * 6);
    this.point
      .copy(this.center)
      .addScaledVector(this.normal, VR_HAND_PALM_CENTER_HALF)
      .toArray(this.positions, n * 6 + 3);
    this.windingSet();
    this.attribute.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  /**
   * Reads the palm's frame: its length and width directions and its normal.
   *
   * @param pose Hand pose.
   */
  private frameRead(pose: VrHandPose): void {
    pose.copyJointTo(VR_HAND_WRIST, this.wrist);
    pose.copyJointTo(VR_HAND_MIDDLE_PROXIMAL, this.along).sub(this.wrist);
    pose.copyJointTo(VR_HAND_PALM_INDEX, this.across).sub(pose.copyJointTo(VR_HAND_PALM_PINKY, this.point));
    this.normal.crossVectors(this.along, this.across).normalize();
    this.across.normalize();
  }

  /**
   * Reads the rim points and the middle point.
   *
   * @param pose Hand pose.
   */
  private rimRead(pose: VrHandPose): void {
    const first = this.rim[0];
    const last = this.rim[VR_HAND_PALM_RIM_COUNT - 1];
    if (!first || !last) return;
    first.copy(this.wrist).addScaledVector(this.across, VR_HAND_PALM_WRIST_HALF);
    last.copy(this.wrist).addScaledVector(this.across, -VR_HAND_PALM_WRIST_HALF);
    this.center.set(0, 0, 0);
    VR_HAND_PALM_RIM.forEach((joint, index) =>
      this.center.add(pose.copyJointTo(joint, this.rim[index + 1] ?? this.point)),
    );
    this.center.add(first).add(last).divideScalar(VR_HAND_PALM_RIM_COUNT);
  }

  /** Picks the winding that faces the shell's triangles outward. */
  private windingSet(): void {
    const a = this.rim[0];
    const b = this.rim[1];
    if (!a || !b) return;
    this.point.subVectors(a, this.center).cross(this.along.subVectors(b, this.center));
    const index = this.point.dot(this.normal) > 0 ? this.indicesForward : this.indicesFlipped;
    if (this.mesh.geometry.index !== index) this.mesh.geometry.setIndex(index);
  }

  /** Frees the geometry (the material belongs to the hand view). */
  dispose(): void {
    this.mesh.geometry.dispose();
  }
}
