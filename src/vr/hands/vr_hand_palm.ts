import * as THREE from 'three';
import { VR_HAND_MIDDLE_PROXIMAL, VR_HAND_WRIST } from './vr_hand_joints.js';
import { vrHandNormalAttribute } from './vr_hand_fingers.js';
import { vrHandNormalsCompute } from './vr_hand_normals.js';
import type { VrHandPose } from './vr_hand_pose.js';

/**
 * Joints along the palm's rim after the thumb-side wrist corner: thumb base,
 * knuckles, pinky base.
 */
const VR_HAND_PALM_RIM: readonly number[] = [1, 2, 6, 11, 16, 21, 20];

/** Knuckles on the palm's rim (the fingers' roots). */
const VR_HAND_PALM_KNUCKLES: readonly number[] = [6, 11, 16, 21];

/**
 * How far the knuckle rim points sit back toward the wrist (meters), so the
 * finger roots cover the palm's front corners instead of a step showing.
 */
const VR_HAND_PALM_KNUCKLE_BACK = 0.007;

/** Index and pinky knuckles (the palm's width). */
const VR_HAND_PALM_INDEX = 6;
const VR_HAND_PALM_PINKY = 21;

/**
 * Rim points: thumb-side wrist corner, the rim joints, pinky-side wrist corner
 * and the middle of the heel (rounding the heel instead of a straight edge).
 */
const VR_HAND_PALM_CONTROL_COUNT = VR_HAND_PALM_RIM.length + 3;

/**
 * Rim points drawn per control point: the outline runs as a smooth curve
 * through the control points instead of a polygon with corners at the
 * knuckles.
 */
const VR_HAND_PALM_RIM_SPLIT = 3;

/** Points on the drawn rim. */
const VR_HAND_PALM_RIM_COUNT = VR_HAND_PALM_CONTROL_COUNT * VR_HAND_PALM_RIM_SPLIT;

/** Half the palm's thickness at its rim and at its middle (meters). */
const VR_HAND_PALM_RIM_HALF = 0.0102;
const VR_HAND_PALM_CENTER_HALF = 0.0158;

/**
 * Half thickness at the thumb web (thin skin) and along the pinky side (the
 * fleshy outer edge), meters.
 */
const VR_HAND_PALM_WEB_HALF = 0.0075;
const VR_HAND_PALM_PINKY_SIDE_HALF = 0.0115;

/**
 * Half the palm's thickness at its heel's corners and middle, about as thick as
 * the wrist it flows into (meters).
 */
const VR_HAND_PALM_HEEL_CORNER_HALF = 0.012;
const VR_HAND_PALM_HEEL_HALF = 0.0135;

/** How far the heel's middle bulges past the wrist corners (meters). */
const VR_HAND_PALM_HEEL_ROUND = 0.002;

/**
 * The rings on each face, from the edge inward: how far inside the rim each
 * sits (meters, or at least a share of the way to the middle) and its half
 * thickness as a share of the rim's. Two close rings round the edge like a
 * fleshy side instead of a slab; two wide ones dome the face.
 */
const VR_HAND_PALM_RINGS: readonly { inset: number; share: number; half: number }[] = [
  { inset: 0.0025, share: 0, half: 0.68 },
  { inset: 0.0075, share: 0, half: 0.96 },
  { inset: 0, share: 0.4, half: 1.32 },
  { inset: 0, share: 0.72, half: 1.5 },
];

/** Rings per face. */
const VR_HAND_PALM_RING_COUNT = VR_HAND_PALM_RINGS.length;

/**
 * How far the thumb web's rim point is drawn from the thumb knuckle toward the
 * index knuckle (keeps the web from spreading into a flap).
 */
const VR_HAND_PALM_WEB_PULL = 0.3;

/** How far the wrist corners sit to each side of the wrist joint (meters). */
const VR_HAND_PALM_WRIST_HALF = 0.019;

/**
 * Half thickness of the palm at a rim control point: fullest at the heel's
 * middle, a little less at its corners and the pinky side, thinner along the
 * knuckles and thinnest at the thumb web.
 *
 * @param index Rim control point.
 * @returns Half thickness (meters).
 */
export function vrHandPalmRimHalf(index: number): number {
  if (index === VR_HAND_PALM_CONTROL_COUNT - 1) return VR_HAND_PALM_HEEL_HALF;
  if (index === 0 || index === VR_HAND_PALM_CONTROL_COUNT - 2) return VR_HAND_PALM_HEEL_CORNER_HALF;
  if (index === 2) return VR_HAND_PALM_WEB_HALF;
  return index === VR_HAND_PALM_CONTROL_COUNT - 3 ? VR_HAND_PALM_PINKY_SIDE_HALF : VR_HAND_PALM_RIM_HALF;
}

/**
 * Builds the shell's triangles: the edge ring (n vertices) on the palm's middle
 * surface, then per face (back, then front) its rings from the edge inward (n
 * each), then the back and front middles. Each face steps from the edge through
 * its rings and fans to its middle.
 *
 * @param flip Reverse the winding (the hand is mirrored).
 * @returns Index list.
 */
function vrHandPalmIndices(flip: boolean): number[] {
  const n = VR_HAND_PALM_RIM_COUNT;
  const indices: number[] = [];
  const tri = (a: number, b: number, c: number): void => void (flip ? indices.push(a, c, b) : indices.push(a, b, c));
  for (const isFront of [false, true]) {
    const add = (a: number, b: number, c: number): void => (isFront ? tri(a, c, b) : tri(a, b, c));
    const first = n + (isFront ? VR_HAND_PALM_RING_COUNT * n : 0);
    vrHandPalmStrip(0, first, n, add);
    for (let ring = 0; ring < VR_HAND_PALM_RING_COUNT - 1; ring++)
      vrHandPalmStrip(first + ring * n, first + (ring + 1) * n, n, add);
    vrHandPalmFan(first + (VR_HAND_PALM_RING_COUNT - 1) * n, vrHandPalmMiddle(isFront), n, add);
  }
  return indices;
}

/**
 * Index of a face's middle vertex.
 *
 * @param isFront Whether it is the front face's.
 * @returns Vertex index.
 */
function vrHandPalmMiddle(isFront: boolean): number {
  return VR_HAND_PALM_RIM_COUNT * (1 + 2 * VR_HAND_PALM_RING_COUNT) + (isFront ? 1 : 0);
}

/**
 * Adds the quads between an outer ring and the next ring inward.
 *
 * @param outer First vertex of the outer ring.
 * @param inner First vertex of the inner ring.
 * @param n Ring size.
 * @param add Adds a triangle.
 */
function vrHandPalmStrip(
  outer: number,
  inner: number,
  n: number,
  add: (a: number, b: number, c: number) => void,
): void {
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    add(inner + i, inner + j, outer + j);
    add(inner + i, outer + j, outer + i);
  }
}

/**
 * Adds the fan from the innermost ring to a face's middle.
 *
 * @param ring First vertex of the ring.
 * @param middle Middle vertex.
 * @param n Ring size.
 * @param add Adds a triangle.
 */
function vrHandPalmFan(ring: number, middle: number, n: number, add: (a: number, b: number, c: number) => void): void {
  for (let i = 0; i < n; i++) add(middle, ring + ((i + 1) % n), ring + i);
}

/**
 * A point on a uniform Catmull-Rom segment.
 *
 * @param a Point before the segment.
 * @param b Segment start.
 * @param c Segment end.
 * @param d Point after the segment.
 * @param t Position along the segment (0 to 1).
 * @param target Destination.
 * @returns The target.
 */
export function vrHandCatmullRom(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  t: number,
  target: THREE.Vector3,
): THREE.Vector3 {
  const t2 = t * t;
  const t3 = t2 * t;
  return target
    .set(0, 0, 0)
    .addScaledVector(a, -0.5 * t3 + t2 - 0.5 * t)
    .addScaledVector(b, 1.5 * t3 - 2.5 * t2 + 1)
    .addScaledVector(c, -1.5 * t3 + 2 * t2 + 0.5 * t)
    .addScaledVector(d, 0.5 * t3 - 0.5 * t2);
}

/**
 * The palm: a rounded shell spanned between the wrist, the thumb base and the
 * knuckles, rebuilt from the joints every frame (tracked or drawn hands), so
 * the fingers grow out of a hand instead of a bare joint skeleton.
 */
export class VrHandPalm {
  readonly mesh: THREE.Mesh;
  private readonly positions = new Float32Array((VR_HAND_PALM_RIM_COUNT * (1 + 2 * VR_HAND_PALM_RING_COUNT) + 2) * 3);
  private readonly attribute = new THREE.BufferAttribute(this.positions, 3);
  private readonly indicesForward = new THREE.Uint16BufferAttribute(vrHandPalmIndices(false), 1);
  private readonly indicesFlipped = new THREE.Uint16BufferAttribute(vrHandPalmIndices(true), 1);
  private readonly controls = Array.from({ length: VR_HAND_PALM_CONTROL_COUNT }, () => new THREE.Vector3());
  private readonly rim = Array.from({ length: VR_HAND_PALM_RIM_COUNT }, () => new THREE.Vector3());
  private readonly halves = new Float32Array(VR_HAND_PALM_RIM_COUNT);
  private readonly center = new THREE.Vector3();
  private readonly inner = new THREE.Vector3();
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
    geometry.setAttribute('normal', vrHandNormalAttribute(this.positions.length));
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
    this.rimSmooth();
    const n = VR_HAND_PALM_RIM_COUNT;
    for (let i = 0; i < n; i++) {
      const rimPoint = this.rim[i] ?? this.center;
      rimPoint.toArray(this.positions, i * 3);
      for (let k = 0; k < VR_HAND_PALM_RINGS.length; k++) {
        const ring = VR_HAND_PALM_RINGS[k];
        if (ring) this.ringPointWrite(rimPoint, this.halves[i] ?? 0, ring, n * (1 + k) + i);
      }
    }
    this.pairWrite(this.center, VR_HAND_PALM_CENTER_HALF, vrHandPalmMiddle(false), vrHandPalmMiddle(true));
    this.windingSet();
    this.attribute.needsUpdate = true;
    vrHandNormalsCompute(this.mesh.geometry);
  }

  /**
   * Writes one ring's pair of vertices for a rim point.
   *
   * @param rimPoint Rim point.
   * @param rimHalf Half thickness at the rim point.
   * @param ring Ring.
   * @param back Back face vertex (the front one is a face's rings later).
   */
  private ringPointWrite(
    rimPoint: THREE.Vector3,
    rimHalf: number,
    ring: { inset: number; share: number; half: number },
    back: number,
  ): void {
    const length = this.point.subVectors(this.center, rimPoint).length();
    const share = Math.max(ring.share, length > 0 ? Math.min(ring.inset / length, 0.5) : 0);
    this.inner.lerpVectors(rimPoint, this.center, share);
    const half = Math.min(rimHalf * ring.half, VR_HAND_PALM_CENTER_HALF);
    this.pairWrite(this.inner, half, back, back + VR_HAND_PALM_RING_COUNT * VR_HAND_PALM_RIM_COUNT);
  }

  /**
   * Writes a point pushed out to both faces.
   *
   * @param point Point on the palm's middle surface.
   * @param half Half thickness there.
   * @param back Vertex on the back face.
   * @param front Vertex on the front face.
   */
  private pairWrite(point: THREE.Vector3, half: number, back: number, front: number): void {
    this.point
      .copy(point)
      .addScaledVector(this.normal, -half)
      .toArray(this.positions, back * 3);
    this.point
      .copy(point)
      .addScaledVector(this.normal, half)
      .toArray(this.positions, front * 3);
  }

  /**
   * Reads the palm's frame: its length and width directions and its normal.
   *
   * @param pose Hand pose.
   */
  private frameRead(pose: VrHandPose): void {
    pose.copyJointTo(VR_HAND_WRIST, this.wrist);
    pose.copyJointTo(VR_HAND_MIDDLE_PROXIMAL, this.along).sub(this.wrist).normalize();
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
    const first = this.controls[0];
    const last = this.controls[VR_HAND_PALM_CONTROL_COUNT - 2];
    const heel = this.controls[VR_HAND_PALM_CONTROL_COUNT - 1];
    if (!first || !last || !heel) return;
    first.copy(this.wrist).addScaledVector(this.across, VR_HAND_PALM_WRIST_HALF);
    last.copy(this.wrist).addScaledVector(this.across, -VR_HAND_PALM_WRIST_HALF);
    heel.copy(this.wrist).addScaledVector(this.along, -VR_HAND_PALM_HEEL_ROUND);
    this.center.set(0, 0, 0);
    for (let index = 0; index < VR_HAND_PALM_RIM.length; index++) {
      this.center.add(this.rimJointRead(pose, VR_HAND_PALM_RIM[index] ?? 0, index + 1));
    }
    this.center.add(first).add(last).add(heel).divideScalar(VR_HAND_PALM_CONTROL_COUNT);
    this.webPull(pose);
  }

  /**
   * Runs the drawn rim as a closed Catmull-Rom curve through the control
   * points, its half thickness blended between theirs.
   */
  private rimSmooth(): void {
    const n = VR_HAND_PALM_CONTROL_COUNT;
    for (let i = 0; i < n; i++) {
      const a = this.controls[(i - 1 + n) % n];
      const b = this.controls[i];
      const c = this.controls[(i + 1) % n];
      const d = this.controls[(i + 2) % n];
      const halfB = vrHandPalmRimHalf(i);
      const halfC = vrHandPalmRimHalf((i + 1) % n);
      for (let step = 0; step < VR_HAND_PALM_RIM_SPLIT; step++) {
        const t = step / VR_HAND_PALM_RIM_SPLIT;
        const at = i * VR_HAND_PALM_RIM_SPLIT + step;
        vrHandCatmullRom(
          a ?? this.center,
          b ?? this.center,
          c ?? this.center,
          d ?? this.center,
          t,
          this.rim[at] ?? this.point,
        );
        this.halves[at] = THREE.MathUtils.lerp(halfB, halfC, t);
      }
    }
  }

  /**
   * Reads one rim joint into its rim point, knuckles set back a little.
   *
   * @param pose Hand pose.
   * @param joint Joint.
   * @param index Rim point.
   * @returns The rim point.
   */
  private rimJointRead(pose: VrHandPose, joint: number, index: number): THREE.Vector3 {
    const point = pose.copyJointTo(joint, this.controls[index] ?? this.point);
    if (VR_HAND_PALM_KNUCKLES.includes(joint)) point.addScaledVector(this.along, -VR_HAND_PALM_KNUCKLE_BACK);
    return point;
  }

  /**
   * Draws the thumb web's rim point (after the averaging, so the middle stays
   * put) toward the index knuckle.
   *
   * @param pose Hand pose.
   */
  private webPull(pose: VrHandPose): void {
    const web = this.controls[2];
    if (web) web.lerp(pose.copyJointTo(VR_HAND_PALM_INDEX, this.point), VR_HAND_PALM_WEB_PULL);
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
