import * as THREE from 'three';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { vrHandPalmNormal } from './vr_hand_gestures.js';
import type { VrHandPose } from './vr_hand_pose.js';

/**
 * Joint chains drawn as one tube each, thumb first. Each starts inside the palm
 * (half way along the metacarpal), so the knuckles rise out of the palm.
 */
export const VR_HAND_FINGER_CHAINS: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4],
  [5, 6, 7, 8, 9],
  [10, 11, 12, 13, 14],
  [15, 16, 17, 18, 19],
  [20, 21, 22, 23, 24],
];

/** Bones per chain, and where along the chain (in bones) the tube starts. */
const VR_HAND_FINGER_BONES = 4;
const VR_HAND_FINGER_START = 0.55;

/** Vertices around each ring. */
const VR_HAND_FINGER_SIDES = 12;

/** Rings along the bones, from the start to the tip joint. */
const VR_HAND_FINGER_BODY_RINGS = 12;

/** Rings rounding the fingertip, before the single tip vertex. */
const VR_HAND_FINGER_CAP_RINGS = 3;

/** Rings of a four-joint chain. */
const VR_HAND_FINGER_RINGS = VR_HAND_FINGER_BODY_RINGS + VR_HAND_FINGER_CAP_RINGS;

/** Vertices of one chain. */
const VR_HAND_FINGER_VERTICES = VR_HAND_FINGER_RINGS * VR_HAND_FINGER_SIDES + 1;

/** Fingers are a little wider than thick (side and back half-axes / radius). */
const VR_HAND_FINGER_WIDE = 1.08;
const VR_HAND_FINGER_THICK = 0.9;

/** Nail patch grid (across x along) and where it sits on the last bone. */
const VR_HAND_NAIL_COLUMNS = 4;
const VR_HAND_NAIL_ROWS = 3;
const VR_HAND_NAIL_START = 0.4;
const VR_HAND_NAIL_ARC = 1.15;
const VR_HAND_NAIL_LIFT = 1.04;

/** One ring placement: centre, axis, the ring's back direction and half-axes. */
interface VrHandRing {
  center: THREE.Vector3;
  axis: THREE.Vector3;
  up: THREE.Vector3;
  wide: number;
  thick: number;
}

/**
 * Builds the triangles of the finger tubes: quads between rings and a fan to
 * the tip vertex.
 *
 * @returns Index list.
 */
function vrHandFingerIndices(): number[] {
  const indices: number[] = [];
  const sides = VR_HAND_FINGER_SIDES;
  for (let chain = 0; chain < VR_HAND_FINGER_CHAINS.length; chain++) {
    const base = chain * VR_HAND_FINGER_VERTICES;
    for (let ring = 0; ring < VR_HAND_FINGER_RINGS - 1; ring++) {
      for (let side = 0; side < sides; side++) {
        const a = base + ring * sides + side;
        const b = base + ring * sides + ((side + 1) % sides);
        indices.push(a, b, b + sides, a, b + sides, a + sides);
      }
    }
    const last = base + (VR_HAND_FINGER_RINGS - 1) * sides;
    const tip = base + VR_HAND_FINGER_RINGS * sides;
    for (let side = 0; side < sides; side++) indices.push(last + side, last + ((side + 1) % sides), tip);
  }
  return indices;
}

/**
 * Builds the nail patches' triangles.
 *
 * @returns Index list.
 */
function vrHandNailIndices(): number[] {
  const indices: number[] = [];
  const columns = VR_HAND_NAIL_COLUMNS;
  const perNail = columns * VR_HAND_NAIL_ROWS;
  for (let nail = 0; nail < VR_HAND_FINGER_CHAINS.length; nail++) {
    for (let row = 0; row < VR_HAND_NAIL_ROWS - 1; row++) {
      for (let column = 0; column < columns - 1; column++) {
        const a = nail * perNail + row * columns + column;
        indices.push(a, a + 1, a + columns + 1, a, a + columns + 1, a + columns);
      }
    }
  }
  return indices;
}

/**
 * Makes a dynamic mesh over a position buffer.
 *
 * @param positions Position buffer.
 * @param indices Triangles.
 * @param material Material.
 * @returns Mesh.
 */
function vrHandDynamicMesh(positions: Float32Array, indices: number[], material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(positions, 3);
  attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute);
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * The fingers as continuous skin: one smooth tube per finger through its
 * tracked joints (thickness from the joint radii, slightly flattened, bending
 * smoothly at the knuckles, a rounded tip) plus a nail on each fingertip. Two
 * draws per hand, rebuilt each frame from the pose without allocating.
 */
export class VrHandFingers {
  readonly skin: THREE.Mesh;
  readonly nails: THREE.Mesh;
  private readonly positions = new Float32Array(VR_HAND_FINGER_CHAINS.length * VR_HAND_FINGER_VERTICES * 3);
  private readonly colors = new Float32Array(VR_HAND_FINGER_CHAINS.length * VR_HAND_FINGER_VERTICES * 3);
  private readonly nailPositions = new Float32Array(
    VR_HAND_FINGER_CHAINS.length * VR_HAND_NAIL_COLUMNS * VR_HAND_NAIL_ROWS * 3,
  );
  private readonly back = new THREE.Vector3();
  private readonly thumbBack = new THREE.Vector3();
  private readonly joints = Array.from({ length: VR_HAND_FINGER_BONES + 1 }, () => new THREE.Vector3());
  private readonly segment = Array.from({ length: VR_HAND_FINGER_BONES }, () => new THREE.Vector3());
  private readonly ring: VrHandRing = {
    center: new THREE.Vector3(),
    axis: new THREE.Vector3(),
    up: new THREE.Vector3(),
    wide: 0,
    thick: 0,
  };
  private readonly side = new THREE.Vector3();
  private readonly point = new THREE.Vector3();

  /**
   * Creates the meshes.
   *
   * @param handedness Which hand (the side the nails face).
   * @param skinMaterial Skin (vertex colors on, for lit fingertips).
   * @param nailMaterial Nails.
   * @param skinColor Base skin color.
   */
  constructor(
    private readonly handedness: VrHandedness,
    skinMaterial: THREE.Material,
    nailMaterial: THREE.Material,
    skinColor: THREE.Color,
  ) {
    this.skin = vrHandDynamicMesh(this.positions, vrHandFingerIndices(), skinMaterial);
    for (let index = 0; index < this.colors.length; index += 3) skinColor.toArray(this.colors, index);
    this.skin.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.skin.name = 'VR Fingers';
    this.nails = vrHandDynamicMesh(this.nailPositions, vrHandNailIndices(), nailMaterial);
    this.nails.name = 'VR Nails';
  }

  /**
   * Rebuilds the fingers from a pose.
   *
   * @param pose Hand pose (valid).
   */
  update(pose: VrHandPose): void {
    vrHandPalmNormal(pose, this.handedness, this.back).negate();
    pose.copyJointTo(1, this.thumbBack).sub(pose.copyJointTo(6, this.point)).normalize();
    this.thumbBack.multiplyScalar(0.85).addScaledVector(this.back, 0.5).normalize();
    VR_HAND_FINGER_CHAINS.forEach((chain, index) => this.chainWrite(pose, chain, index));
    this.skin.geometry.getAttribute('position').needsUpdate = true;
    this.nails.geometry.getAttribute('position').needsUpdate = true;
    this.skin.geometry.computeVertexNormals();
    this.nails.geometry.computeVertexNormals();
  }

  /**
   * Colors a fingertip (a key or widget under it) or puts its skin back.
   *
   * @param chain Finger, thumb first.
   * @param color Color.
   */
  tipColor(chain: number, color: THREE.Color): void {
    const from =
      (chain * VR_HAND_FINGER_VERTICES + (VR_HAND_FINGER_RINGS - VR_HAND_FINGER_CAP_RINGS - 1) * VR_HAND_FINGER_SIDES) *
      3;
    const to = (chain + 1) * VR_HAND_FINGER_VERTICES * 3;
    for (let index = from; index < to; index += 3) color.toArray(this.colors, index);
    this.skin.geometry.getAttribute('color').needsUpdate = true;
  }

  /**
   * Writes one finger's tube and nail.
   *
   * @param pose Pose.
   * @param chain Joint chain.
   * @param index Finger index.
   */
  private chainWrite(pose: VrHandPose, chain: readonly number[], index: number): void {
    chain.forEach((joint, at) => pose.copyJointTo(joint, this.joints[at] ?? this.point));
    for (let at = 0; at < VR_HAND_FINGER_BONES; at++) {
      this.segment[at]?.subVectors(this.joints[at + 1] ?? this.point, this.joints[at] ?? this.point).normalize();
    }
    const up = index === 0 ? this.thumbBack : this.back;
    const base = index * VR_HAND_FINGER_VERTICES;
    const span = VR_HAND_FINGER_BONES - VR_HAND_FINGER_START;
    for (let ring = 0; ring < VR_HAND_FINGER_BODY_RINGS; ring++) {
      this.boneRing(pose, chain, VR_HAND_FINGER_START + (span * ring) / (VR_HAND_FINGER_BODY_RINGS - 1), up);
      this.ringWrite(base + ring * VR_HAND_FINGER_SIDES);
    }
    this.capWrite(base, up, pose.radii[chain[VR_HAND_FINGER_BONES] ?? 0] ?? 0.008);
    this.nailWrite(pose, chain, index, up);
  }

  /**
   * Places a ring along the bones (parameter in bones from the chain's first
   * joint). The axis blends into the neighbouring bone near each joint, so the
   * finger bends smoothly.
   *
   * @param pose Pose (radii).
   * @param chain Joint chain.
   * @param at Position along the chain.
   * @param up Back-of-hand direction.
   */
  private boneRing(pose: VrHandPose, chain: readonly number[], at: number, up: THREE.Vector3): void {
    const last = VR_HAND_FINGER_BONES - 1;
    const bone = Math.min(last, Math.floor(at));
    const blend = at - bone;
    this.ring.center.lerpVectors(this.joints[bone] ?? this.point, this.joints[bone + 1] ?? this.point, blend);
    const neighbour = blend < 0.5 ? Math.max(0, bone - 1) : Math.min(last, bone + 1);
    this.ring.axis
      .copy(this.segment[bone] ?? up)
      .lerp(this.segment[neighbour] ?? up, Math.abs(blend - 0.5))
      .normalize();
    const radius = THREE.MathUtils.lerp(
      pose.radii[chain[bone] ?? 0] ?? 0,
      pose.radii[chain[bone + 1] ?? 0] ?? 0,
      blend,
    );
    this.ringShape(up, radius);
  }

  /**
   * Sets the ring's back direction square to its axis and its half-axes.
   *
   * @param up Back-of-hand direction.
   * @param radius Joint radius.
   */
  private ringShape(up: THREE.Vector3, radius: number): void {
    this.ring.up.copy(up).addScaledVector(this.ring.axis, -up.dot(this.ring.axis)).normalize();
    this.ring.wide = radius * VR_HAND_FINGER_WIDE;
    this.ring.thick = radius * VR_HAND_FINGER_THICK;
  }

  /**
   * Writes the current ring's vertices.
   *
   * @param vertex First vertex index.
   */
  private ringWrite(vertex: number): void {
    const { center, axis, up, wide, thick } = this.ring;
    this.side.crossVectors(axis, up);
    for (let side = 0; side < VR_HAND_FINGER_SIDES; side++) {
      const angle = (side / VR_HAND_FINGER_SIDES) * Math.PI * 2;
      this.point
        .copy(center)
        .addScaledVector(this.side, Math.sin(angle) * wide)
        .addScaledVector(up, Math.cos(angle) * thick)
        .toArray(this.positions, (vertex + side) * 3);
    }
  }

  /**
   * Rounds the fingertip past the tip joint.
   *
   * @param base First vertex of the chain.
   * @param up Back-of-hand direction.
   * @param radius Tip radius.
   */
  private capWrite(base: number, up: THREE.Vector3, radius: number): void {
    const tip = this.joints[VR_HAND_FINGER_BONES] ?? this.point;
    this.ring.axis.copy(this.segment[VR_HAND_FINGER_BONES - 1] ?? up);
    const first = base + VR_HAND_FINGER_BODY_RINGS * VR_HAND_FINGER_SIDES;
    for (let ring = 1; ring <= VR_HAND_FINGER_CAP_RINGS; ring++) {
      const angle = (ring / (VR_HAND_FINGER_CAP_RINGS + 1)) * Math.PI * 0.5;
      this.ring.center.copy(tip).addScaledVector(this.ring.axis, Math.sin(angle) * radius * 0.9);
      this.ringShape(up, radius * Math.cos(angle));
      this.ringWrite(first + (ring - 1) * VR_HAND_FINGER_SIDES);
    }
    this.point.copy(tip).addScaledVector(this.ring.axis, radius * 0.9);
    this.point.toArray(this.positions, (base + VR_HAND_FINGER_RINGS * VR_HAND_FINGER_SIDES) * 3);
  }

  /**
   * Lays the nail over the back of the last bone, curved with the finger.
   *
   * @param pose Pose (radii).
   * @param chain Joint chain.
   * @param index Finger index.
   * @param up Back-of-hand direction.
   */
  private nailWrite(pose: VrHandPose, chain: readonly number[], index: number, up: THREE.Vector3): void {
    const from = this.joints[VR_HAND_FINGER_BONES - 1] ?? this.point;
    const to = this.joints[VR_HAND_FINGER_BONES] ?? this.point;
    const radius = pose.radii[chain[VR_HAND_FINGER_BONES] ?? 0] ?? 0.008;
    this.ring.axis.copy(this.segment[VR_HAND_FINGER_BONES - 1] ?? up);
    this.ringShape(up, radius * VR_HAND_NAIL_LIFT);
    this.side.crossVectors(this.ring.axis, this.ring.up);
    const first = index * VR_HAND_NAIL_COLUMNS * VR_HAND_NAIL_ROWS;
    for (let row = 0; row < VR_HAND_NAIL_ROWS; row++) {
      const along = VR_HAND_NAIL_START + ((1.05 - VR_HAND_NAIL_START) * row) / (VR_HAND_NAIL_ROWS - 1);
      this.ring.center.lerpVectors(from, to, along);
      for (let column = 0; column < VR_HAND_NAIL_COLUMNS; column++) {
        const angle = (column / (VR_HAND_NAIL_COLUMNS - 1) - 0.5) * VR_HAND_NAIL_ARC;
        this.point
          .copy(this.ring.center)
          .addScaledVector(this.side, Math.sin(angle) * this.ring.wide)
          .addScaledVector(this.ring.up, Math.cos(angle) * this.ring.thick)
          .toArray(this.nailPositions, (first + row * VR_HAND_NAIL_COLUMNS + column) * 3);
      }
    }
  }

  /** Frees the geometry (materials belong to the hand view). */
  dispose(): void {
    this.skin.geometry.dispose();
    this.nails.geometry.dispose();
  }
}
