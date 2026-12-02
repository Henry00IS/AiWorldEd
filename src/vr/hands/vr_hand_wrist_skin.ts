import * as THREE from 'three';

/**
 * Where the wrist bend starts and ends, measured behind the wrist joint
 * (meters).
 */
const VR_HAND_WRIST_SKIN_BEND_START = 0;
const VR_HAND_WRIST_SKIN_BEND_END = 0.03;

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
  private readonly local = new THREE.Vector3();
  private readonly inHand = new THREE.Vector3();
  private readonly inArm = new THREE.Vector3();
  private readonly axisHand = new THREE.Vector3();
  private readonly axisArm = new THREE.Vector3();

  /**
   * Keeps the rest shape of a unit wrist geometry (height -0.5 to 0.5 on +Y).
   *
   * @param geometry Geometry to bend in place.
   */
  constructor(private readonly geometry: THREE.BufferGeometry) {
    this.rest = Float32Array.from(geometry.getAttribute('position').array);
  }

  /**
   * Writes this frame's bent shape.
   *
   * @param frame Wrist frame.
   */
  update(frame: VrHandWristFrame): void {
    const position = this.geometry.getAttribute('position');
    for (let index = 0; index < position.count; index++) {
      this.vertexPlace(index, frame);
      position.setXYZ(index, this.inHand.x, this.inHand.y, this.inHand.z);
    }
    position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
  }

  /**
   * Places one vertex between its spot in the hand's frame and in the forearm's
   * (result in the hand scratch vector), keeping its distance from the joint
   * and from the wrist's axis so the bend does not pinch the wrist.
   *
   * @param index Vertex.
   * @param frame Wrist frame.
   */
  private vertexPlace(index: number, frame: VrHandWristFrame): void {
    const rest = this.rest;
    const height = (rest[index * 3 + 1] ?? 0) * frame.size.y + frame.offset;
    this.local.set((rest[index * 3] ?? 0) * frame.size.x, 0, (rest[index * 3 + 2] ?? 0) * frame.size.z);
    const radius = this.local.length();
    const weight = vrHandWristBendWeight(height);
    this.inHand.copy(this.local).applyMatrix4(frame.hand);
    this.inArm.copy(this.local).applyMatrix4(frame.forearm);
    this.inHand.lerp(this.inArm, weight).setLength(radius);
    this.axisHand.set(0, height, 0).applyMatrix4(frame.hand);
    this.axisArm.set(0, height, 0).applyMatrix4(frame.forearm);
    this.axisHand.lerp(this.axisArm, weight).setLength(Math.abs(height));
    this.inHand.add(this.axisHand).add(frame.origin);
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
