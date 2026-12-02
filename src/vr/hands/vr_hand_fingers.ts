import * as THREE from 'three';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { vrHandPalmNormal } from './vr_hand_gestures.js';
import { vrHandNormalsCompute } from './vr_hand_normals.js';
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

/**
 * Where the thumb's tube starts (its first bone runs from the wrist, mostly
 * under the palm's thumb side, so it rises out of the palm late).
 */
const VR_HAND_THUMB_START = 0.8;

/**
 * The tube's start narrows to this share of its radius, sinking into the palm
 * instead of ending in an open rim, over this many bones.
 */
const VR_HAND_FINGER_ROOT_SHARE = 0.3;
const VR_HAND_FINGER_ROOT_SPAN = 0.4;

/** Vertices around each ring. */
const VR_HAND_FINGER_SIDES = 12;

/** Sine and cosine of each ring vertex's angle. */
const VR_HAND_FINGER_SIN = Float32Array.from({ length: VR_HAND_FINGER_SIDES }, (_, index) =>
  Math.sin((index / VR_HAND_FINGER_SIDES) * Math.PI * 2),
);
const VR_HAND_FINGER_COS = Float32Array.from({ length: VR_HAND_FINGER_SIDES }, (_, index) =>
  Math.cos((index / VR_HAND_FINGER_SIDES) * Math.PI * 2),
);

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

/**
 * Nail patch grid (across x along), where it starts and ends on the last bone
 * (ending before the rounded tip, so it never stands off it), its arc and how
 * far it sits over the skin there (share of the skin's radius).
 */
const VR_HAND_NAIL_COLUMNS = 4;
const VR_HAND_NAIL_ROWS = 3;
const VR_HAND_NAIL_START = 0.4;
const VR_HAND_NAIL_END = 0.97;
const VR_HAND_NAIL_ARC = 1.15;
const VR_HAND_NAIL_LIFT = 1.05;

/** One ring placement: centre, axis, the ring's back direction and half-axes. */
interface VrHandRing {
  center: THREE.Vector3;
  axis: THREE.Vector3;
  up: THREE.Vector3;
  wide: number;
  thick: number;
}

/**
 * Radius of a chain's joint for its tube. The thumb's chain starts at the
 * wrist, whose radius would swell the thumb's root into a flap, so it takes the
 * thumb base's radius there.
 *
 * @param pose Pose (radii).
 * @param chain Joint chain.
 * @param at Joint along the chain.
 * @returns Radius (meters).
 */
export function vrHandChainRadius(pose: VrHandPose, chain: readonly number[], at: number): number {
  const joint = chain[at] ?? 0;
  const own = joint === 0 ? (chain[at + 1] ?? 0) : joint;
  return pose.radii[own] ?? 0;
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
 * Makes a dynamic normal attribute.
 *
 * @param length Float count.
 * @returns Attribute.
 */
export function vrHandNormalAttribute(length: number): THREE.BufferAttribute {
  return new THREE.BufferAttribute(new Float32Array(length), 3).setUsage(THREE.DynamicDrawUsage);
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
  private readonly normals = new Float32Array(VR_HAND_FINGER_CHAINS.length * VR_HAND_FINGER_VERTICES * 3);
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
  private readonly ringNormal = new Float32Array(3);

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
    this.skin.geometry.setAttribute(
      'normal',
      new THREE.BufferAttribute(this.normals, 3).setUsage(THREE.DynamicDrawUsage),
    );
    this.skin.name = 'VR Fingers';
    this.nails = vrHandDynamicMesh(this.nailPositions, vrHandNailIndices(), nailMaterial);
    this.nails.name = 'VR Nails';
    this.nails.geometry.setAttribute('normal', vrHandNormalAttribute(this.nailPositions.length));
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
    for (let index = 0; index < VR_HAND_FINGER_CHAINS.length; index++) {
      this.chainWrite(pose, VR_HAND_FINGER_CHAINS[index] ?? [], index);
    }
    this.skin.geometry.getAttribute('position').needsUpdate = true;
    this.nails.geometry.getAttribute('position').needsUpdate = true;
    this.skin.geometry.getAttribute('normal').needsUpdate = true;
    vrHandNormalsCompute(this.nails.geometry);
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
    for (let at = 0; at < chain.length; at++) pose.copyJointTo(chain[at] ?? 0, this.joints[at] ?? this.point);
    for (let at = 0; at < VR_HAND_FINGER_BONES; at++) {
      this.segment[at]?.subVectors(this.joints[at + 1] ?? this.point, this.joints[at] ?? this.point).normalize();
    }
    const up = index === 0 ? this.thumbBack : this.back;
    const base = index * VR_HAND_FINGER_VERTICES;
    const start = index === 0 ? VR_HAND_THUMB_START : VR_HAND_FINGER_START;
    const span = VR_HAND_FINGER_BONES - start;
    for (let ring = 0; ring < VR_HAND_FINGER_BODY_RINGS; ring++) {
      this.boneRing(pose, chain, start + (span * ring) / (VR_HAND_FINGER_BODY_RINGS - 1), up, start);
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
   * @param start Where the tube starts (its root narrows from there).
   */
  private boneRing(pose: VrHandPose, chain: readonly number[], at: number, up: THREE.Vector3, start: number): void {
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
      vrHandChainRadius(pose, chain, bone),
      vrHandChainRadius(pose, chain, bone + 1),
      blend,
    );
    const rise = THREE.MathUtils.smoothstep(at, start, start + VR_HAND_FINGER_ROOT_SPAN);
    this.ringShape(up, radius * THREE.MathUtils.lerp(VR_HAND_FINGER_ROOT_SHARE, 1, rise));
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
   * Writes the current ring's vertices and their normals (the ellipse's own,
   * leaning toward the axis on the rounded tip).
   *
   * @param vertex First vertex index.
   * @param lean How far the normals lean toward the axis (radians).
   */
  private ringWrite(vertex: number, lean = 0): void {
    const { center, axis, up, wide, thick } = this.ring;
    const side = this.side.crossVectors(axis, up);
    const [round, tilt] = [Math.cos(lean), Math.sin(lean)];
    for (let index = 0; index < VR_HAND_FINGER_SIDES; index++) {
      const [sin, cos] = [VR_HAND_FINGER_SIN[index] ?? 0, VR_HAND_FINGER_COS[index] ?? 0];
      const offset = (vertex + index) * 3;
      for (let k = 0; k < 3; k++) {
        const [s, u] = [side.getComponent(k), up.getComponent(k)];
        this.positions[offset + k] = center.getComponent(k) + s * sin * wide + u * cos * thick;
        this.ringNormal[k] = s * sin * thick + u * cos * wide;
      }
      const scale = round / Math.hypot(this.ringNormal[0] ?? 0, this.ringNormal[1] ?? 0, this.ringNormal[2] ?? 0);
      for (let k = 0; k < 3; k++) {
        this.normals[offset + k] = (this.ringNormal[k] ?? 0) * scale + axis.getComponent(k) * tilt;
      }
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
      this.ringWrite(first + (ring - 1) * VR_HAND_FINGER_SIDES, angle);
    }
    this.point.copy(tip).addScaledVector(this.ring.axis, radius * 0.9);
    this.point.toArray(this.positions, (base + VR_HAND_FINGER_RINGS * VR_HAND_FINGER_SIDES) * 3);
    this.ring.axis.toArray(this.normals, (base + VR_HAND_FINGER_RINGS * VR_HAND_FINGER_SIDES) * 3);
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
    const base = vrHandChainRadius(pose, chain, VR_HAND_FINGER_BONES - 1);
    const tip = vrHandChainRadius(pose, chain, VR_HAND_FINGER_BONES);
    this.ring.axis.copy(this.segment[VR_HAND_FINGER_BONES - 1] ?? up);
    const first = index * VR_HAND_NAIL_COLUMNS * VR_HAND_NAIL_ROWS;
    for (let row = 0; row < VR_HAND_NAIL_ROWS; row++) {
      const along = VR_HAND_NAIL_START + ((VR_HAND_NAIL_END - VR_HAND_NAIL_START) * row) / (VR_HAND_NAIL_ROWS - 1);
      this.ringShape(up, THREE.MathUtils.lerp(base, tip, along) * VR_HAND_NAIL_LIFT);
      this.side.crossVectors(this.ring.axis, this.ring.up);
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
