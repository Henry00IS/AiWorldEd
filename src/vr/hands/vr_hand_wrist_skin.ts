import * as THREE from 'three';
import { vrHandNormalsCompute } from './vr_hand_normals.js';
import { vrHandAffineBatch } from './vr_hand_pose.js';

/**
 * Where the wrist bend starts and ends, measured behind the wrist joint
 * (meters).
 */
const VR_HAND_WRIST_SKIN_BEND_START = 0;
const VR_HAND_WRIST_SKIN_BEND_END = 0.03;

/**
 * How much any entry of the forearm's frame must change before the wrist is
 * re-skinned (about half a degree: too little to see on a wrist).
 */
const VR_HAND_WRIST_SKIN_EPSILON = 0.008;

/** One frame of the wrist piece: where it sits and how it is sized. */
export interface VrHandWristFrame {
  /** Wrist joint (world). */
  readonly origin: THREE.Vector3;
  /** Frame of the hand (across, back along the hand, back of the hand). */
  readonly hand: THREE.Matrix4;
  /** Frame of the forearm (across, toward the elbow, back of the arm). */
  readonly forearm: THREE.Matrix4;
  /** Distance of the piece's middle behind the joint. */
  readonly offset: number;
  /** Half-width, length and half-thickness of the piece. */
  readonly size: THREE.Vector3;
}

/**
 * Bends the wrist piece like skin over the joint: its palm end stays in the
 * hand's frame (buried in the palm's heel at any wrist angle), its sleeve end
 * follows the forearm, and the skin in between blends smoothly. Writes world
 * positions into the mesh's own geometry each frame without allocating.
 */
export class VrHandWristSkin {
  private readonly rest: Float32Array;
  private readonly local: Float64Array;
  private readonly axis: Float64Array;
  private readonly weights: Float64Array;
  private readonly inHand: Float64Array;
  private readonly inArm: Float64Array;
  private readonly axisHand: Float64Array;
  private readonly axisArm: Float64Array;
  private readonly built = new THREE.Matrix4();
  private readonly hand = new THREE.Matrix4();
  private hasBuilt = false;

  /**
   * Keeps the rest shape of a unit wrist geometry (height -0.5 to 0.5 on +Y).
   *
   * @param geometry Geometry to bend in place.
   */
  constructor(private readonly geometry: THREE.BufferGeometry) {
    this.rest = Float32Array.from(geometry.getAttribute('position').array);
    const size = this.rest.length;
    this.local = new Float64Array(size);
    this.axis = new Float64Array(size);
    this.weights = new Float64Array(size / 3);
    this.inHand = new Float64Array(size);
    this.inArm = new Float64Array(size);
    this.axisHand = new Float64Array(size);
    this.axisArm = new Float64Array(size);
  }

  /**
   * Writes this frame's bent shape, unless the frames match the last one built
   * (then the shape already stands).
   *
   * @param frame Wrist frame.
   * @returns True when it re-skinned.
   */
  update(frame: VrHandWristFrame): boolean {
    if (this.hasBuilt && vrHandMatrixNear(frame.forearm, this.built) && vrHandMatrixNear(frame.hand, this.hand)) {
      return false;
    }
    this.built.copy(frame.forearm);
    this.hand.copy(frame.hand);
    this.hasBuilt = true;
    this.skin(frame);
    return true;
  }

  /**
   * Places every vertex between its spot in the hand's frame and in the
   * forearm's, keeping its distance from the joint and from the wrist's axis so
   * the bend does not pinch the wrist. Works on whole arrays at a time, so it
   * allocates nothing (no loose numbers to box either).
   *
   * @param frame Wrist frame.
   */
  private skin(frame: VrHandWristFrame): void {
    const position = this.geometry.getAttribute('position');
    const count = position.count;
    this.restPlace(frame, count);
    vrHandAffineBatch(frame.hand.elements, this.local, this.inHand, count);
    vrHandAffineBatch(frame.forearm.elements, this.local, this.inArm, count);
    vrHandAffineBatch(frame.hand.elements, this.axis, this.axisHand, count);
    vrHandAffineBatch(frame.forearm.elements, this.axis, this.axisArm, count);
    vrHandWristBlend(this.inHand, this.inArm, this.weights, this.local, count);
    vrHandWristBlend(this.axisHand, this.axisArm, this.weights, this.axis, count);
    vrHandWristSum(position.array as Float32Array, this.inHand, this.axisHand, frame.origin, count);
    position.needsUpdate = true;
    vrHandNormalsCompute(this.geometry);
  }

  /**
   * Writes each vertex's spot around the wrist's axis, its spot on the axis and
   * its bend weight, from the rest shape and the frame's size.
   *
   * @param frame Wrist frame.
   * @param count Vertex count.
   */
  private restPlace(frame: VrHandWristFrame, count: number): void {
    const rest = this.rest;
    for (let index = 0; index < count; index++) {
      const base = index * 3;
      const height = (rest[base + 1] ?? 0) * frame.size.y + frame.offset;
      this.local[base] = (rest[base] ?? 0) * frame.size.x;
      this.local[base + 2] = (rest[base + 2] ?? 0) * frame.size.z;
      this.axis[base + 1] = height;
    }
    vrHandWristBendWeights(this.axis, this.weights, count);
  }
}

/**
 * Blends each point toward its partner by its weight, then sets its distance
 * from the origin to that of its reference point; the result replaces the first
 * points.
 *
 * @param first Points to blend (written).
 * @param second Partner points.
 * @param weights Share of the partner, one per point.
 * @param reference Points whose distance from the origin to keep.
 * @param count Number of points.
 */
export function vrHandWristBlend(
  first: Float64Array,
  second: Float64Array,
  weights: Float64Array,
  reference: Float64Array,
  count: number,
): void {
  for (let index = 0; index < count; index++) {
    const base = index * 3;
    const weight = weights[index] ?? 0;
    const x = (first[base] ?? 0) + ((second[base] ?? 0) - (first[base] ?? 0)) * weight;
    const y = (first[base + 1] ?? 0) + ((second[base + 1] ?? 0) - (first[base + 1] ?? 0)) * weight;
    const z = (first[base + 2] ?? 0) + ((second[base + 2] ?? 0) - (first[base + 2] ?? 0)) * weight;
    const rx = reference[base] ?? 0;
    const ry = reference[base + 1] ?? 0;
    const rz = reference[base + 2] ?? 0;
    const length = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const scale = length / (Math.sqrt(x * x + y * y + z * z) || 1);
    first[base] = x * scale;
    first[base + 1] = y * scale;
    first[base + 2] = z * scale;
  }
}

/**
 * Writes each vertex as the sum of its spot around the axis, its spot on the
 * axis and the wrist joint.
 *
 * @param out Position array.
 * @param around Spots around the axis.
 * @param along Spots on the axis.
 * @param origin Wrist joint.
 * @param count Vertex count.
 */
export function vrHandWristSum(
  out: Float32Array,
  around: Float64Array,
  along: Float64Array,
  origin: THREE.Vector3,
  count: number,
): void {
  for (let base = 0; base < count * 3; base += 3) {
    out[base] = (around[base] ?? 0) + (along[base] ?? 0) + origin.x;
    out[base + 1] = (around[base + 1] ?? 0) + (along[base + 1] ?? 0) + origin.y;
    out[base + 2] = (around[base + 2] ?? 0) + (along[base + 2] ?? 0) + origin.z;
  }
}

/**
 * Share of the forearm's frame at a distance behind the wrist joint: none in
 * the palm, all of it past the bend.
 *
 * @param distance Distance behind the joint (meters).
 * @returns Weight from 0 to 1.
 */
export function vrHandWristBendWeight(distance: number): number {
  return THREE.MathUtils.smoothstep(distance, VR_HAND_WRIST_SKIN_BEND_START, VR_HAND_WRIST_SKIN_BEND_END);
}

/**
 * Writes each vertex's bend weight from its spot on the axis (the same curve as
 * {@link vrHandWristBendWeight}, written out so the loop calls nothing).
 *
 * @param axis Spots on the axis (height in the middle of each three).
 * @param weights Destination, one per vertex.
 * @param count Vertex count.
 */
export function vrHandWristBendWeights(axis: Float64Array, weights: Float64Array, count: number): void {
  const span = VR_HAND_WRIST_SKIN_BEND_END - VR_HAND_WRIST_SKIN_BEND_START;
  for (let index = 0; index < count; index++) {
    const t = Math.min(Math.max(((axis[index * 3 + 1] ?? 0) - VR_HAND_WRIST_SKIN_BEND_START) / span, 0), 1);
    weights[index] = t * t * (3 - 2 * t);
  }
}

/**
 * Tells whether two matrices match within the wrist's epsilon.
 *
 * @param a First.
 * @param b Second.
 * @returns True when every entry is close.
 */
export function vrHandMatrixNear(a: THREE.Matrix4, b: THREE.Matrix4): boolean {
  for (let index = 0; index < 16; index++) {
    if (Math.abs((a.elements[index] ?? 0) - (b.elements[index] ?? 0)) > VR_HAND_WRIST_SKIN_EPSILON) return false;
  }
  return true;
}
