import * as THREE from 'three';
import { VR_HAND_MIDDLE_PROXIMAL, VR_HAND_WRIST } from './vr_hand_joints.js';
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
const VR_HAND_PALM_RIM_COUNT = VR_HAND_PALM_RIM.length + 3;

/**
 * Half the palm's thickness at its rim, on the inner ring and at its middle
 * (meters).
 */
const VR_HAND_PALM_RIM_HALF = 0.0095;
const VR_HAND_PALM_INNER_HALF = 0.0145;
const VR_HAND_PALM_CENTER_HALF = 0.016;

/**
 * Half the palm's thickness at its heel's corners and middle, about as thick as
 * the wrist it flows into (meters).
 */
const VR_HAND_PALM_HEEL_CORNER_HALF = 0.012;
const VR_HAND_PALM_HEEL_HALF = 0.0135;

/** How far the heel's middle bulges past the wrist corners (meters). */
const VR_HAND_PALM_HEEL_ROUND = 0.002;

/**
 * How far the rim's back and front rings sit inside its edge ring, rounding the
 * palm's edge instead of a flat band (meters).
 */
const VR_HAND_PALM_EDGE_INSET = 0.008;

/**
 * How far the thumb web's rim point is drawn from the thumb knuckle toward the
 * index knuckle (keeps the web from spreading into a flap).
 */
const VR_HAND_PALM_WEB_PULL = 0.3;

/** Where the inner ring sits between the rim and the middle. */
const VR_HAND_PALM_INNER_AT = 0.45;

/** How far the wrist corners sit to each side of the wrist joint (meters). */
const VR_HAND_PALM_WRIST_HALF = 0.019;

/**
 * Half thickness of the palm at a rim point: fullest at the heel's middle, a
 * little less at its corners, thinner along the knuckles and the sides.
 *
 * @param index Rim point.
 * @returns Half thickness (meters).
 */
export function vrHandPalmRimHalf(index: number): number {
  if (index === VR_HAND_PALM_RIM_COUNT - 1) return VR_HAND_PALM_HEEL_HALF;
  const isCorner = index === 0 || index === VR_HAND_PALM_RIM_COUNT - 2;
  return isCorner ? VR_HAND_PALM_HEEL_CORNER_HALF : VR_HAND_PALM_RIM_HALF;
}

/**
 * Builds the shell's triangles: on each face a ring of quads from the rim to an
 * inner ring and a fan to the middle point (a dome), and a rounded band of
 * quads from each face's rim out to the edge ring. Vertex layout: rim back, rim
 * front, inner back, inner front (n each), back middle, front middle, edge ring
 * (n).
 *
 * @param flip Reverse the winding (the hand is mirrored).
 * @returns Index list.
 */
function vrHandPalmIndices(flip: boolean): number[] {
  const n = VR_HAND_PALM_RIM_COUNT;
  const indices: number[] = [];
  const tri = (a: number, b: number, c: number): void => void (flip ? indices.push(a, c, b) : indices.push(a, b, c));
  const edge = 4 * n + 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    vrHandPalmBand(i, j, n, edge, tri);
    vrHandPalmFace(i, j, 0, 2 * n, 4 * n, tri, false);
    vrHandPalmFace(i, j, n, 3 * n, 4 * n + 1, tri, true);
  }
  return indices;
}

/**
 * Adds the rounded edge between two neighbouring rim points: back rim to the
 * edge ring, then the edge ring to the front rim.
 *
 * @param i Rim point.
 * @param j Next rim point.
 * @param n Rim point count (first front rim vertex).
 * @param edge First edge ring vertex.
 * @param tri Adds a triangle.
 */
function vrHandPalmBand(
  i: number,
  j: number,
  n: number,
  edge: number,
  tri: (a: number, b: number, c: number) => void,
): void {
  tri(i, j, edge + j);
  tri(i, edge + j, edge + i);
  tri(edge + i, edge + j, n + j);
  tri(edge + i, n + j, n + i);
}

/**
 * Adds one face's triangles between two neighbouring rim points.
 *
 * @param i Rim point.
 * @param j Next rim point.
 * @param rim First rim vertex of the face.
 * @param inner First inner ring vertex of the face.
 * @param middle Middle vertex of the face.
 * @param tri Adds a triangle.
 * @param isFront Whether this is the front face (reversed winding).
 */
function vrHandPalmFace(
  i: number,
  j: number,
  rim: number,
  inner: number,
  middle: number,
  tri: (a: number, b: number, c: number) => void,
  isFront: boolean,
): void {
  const add = (a: number, b: number, c: number): void => (isFront ? tri(a, c, b) : tri(a, b, c));
  add(inner + i, inner + j, rim + j);
  add(inner + i, rim + j, rim + i);
  add(middle, inner + j, inner + i);
}

/**
 * The palm: a rounded shell spanned between the wrist, the thumb base and the
 * knuckles, rebuilt from the joints every frame (tracked or drawn hands), so
 * the fingers grow out of a hand instead of a bare joint skeleton.
 */
export class VrHandPalm {
  readonly mesh: THREE.Mesh;
  private readonly positions = new Float32Array((VR_HAND_PALM_RIM_COUNT * 5 + 2) * 3);
  private readonly attribute = new THREE.BufferAttribute(this.positions, 3);
  private readonly indicesForward = new THREE.Uint16BufferAttribute(vrHandPalmIndices(false), 1);
  private readonly indicesFlipped = new THREE.Uint16BufferAttribute(vrHandPalmIndices(true), 1);
  private readonly rim = Array.from({ length: VR_HAND_PALM_RIM_COUNT }, () => new THREE.Vector3());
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
      rimPoint.toArray(this.positions, (4 * n + 2 + i) * 3);
      this.edgeInset(rimPoint);
      this.pairWrite(this.inner, vrHandPalmRimHalf(i), i, n + i);
      this.inner.lerpVectors(rimPoint, this.center, VR_HAND_PALM_INNER_AT);
      this.pairWrite(this.inner, VR_HAND_PALM_INNER_HALF, 2 * n + i, 3 * n + i);
    }
    this.pairWrite(this.center, VR_HAND_PALM_CENTER_HALF, 4 * n, 4 * n + 1);
    this.windingSet();
    this.attribute.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  /**
   * Sets the inner point to a rim point drawn in toward the middle by the edge
   * inset.
   *
   * @param rimPoint Rim point.
   */
  private edgeInset(rimPoint: THREE.Vector3): void {
    const toCenter = this.point.subVectors(this.center, rimPoint);
    const length = toCenter.length();
    const share = length > 0 ? Math.min(VR_HAND_PALM_EDGE_INSET / length, 0.5) : 0;
    this.inner.lerpVectors(rimPoint, this.center, share);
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
    const first = this.rim[0];
    const last = this.rim[VR_HAND_PALM_RIM_COUNT - 2];
    const heel = this.rim[VR_HAND_PALM_RIM_COUNT - 1];
    if (!first || !last || !heel) return;
    first.copy(this.wrist).addScaledVector(this.across, VR_HAND_PALM_WRIST_HALF);
    last.copy(this.wrist).addScaledVector(this.across, -VR_HAND_PALM_WRIST_HALF);
    heel.copy(this.wrist).addScaledVector(this.along, -VR_HAND_PALM_HEEL_ROUND);
    this.center.set(0, 0, 0);
    VR_HAND_PALM_RIM.forEach((joint, index) => this.center.add(this.rimJointRead(pose, joint, index + 1)));
    this.center.add(first).add(last).add(heel).divideScalar(VR_HAND_PALM_RIM_COUNT);
    this.webPull(pose);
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
    const point = pose.copyJointTo(joint, this.rim[index] ?? this.point);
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
    const web = this.rim[2];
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
