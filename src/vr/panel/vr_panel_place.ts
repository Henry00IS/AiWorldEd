import * as THREE from 'three';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { VR_WORKBENCH_TOP_HEIGHT } from '@/vr/workbench/vr_workbench_layout.js';

/**
 * Where a floating panel sits over the bench: this far toward the free hand's
 * side, above the top and back.
 */
const VR_PANEL_BENCH_SIDE = 0.34;
const VR_PANEL_BENCH_RISE = 0.3;
const VR_PANEL_BENCH_BACK = -0.12;

/**
 * Without the bench: this far ahead of the eyes, below them and toward the free
 * hand's side.
 */
const VR_PANEL_AHEAD = 0.45;
const VR_PANEL_BELOW_EYES = 0.3;
const VR_PANEL_SIDE = 0.14;

/** A bench the panel can ride on. */
export interface VrPanelBench {
  /** Bench root. */
  root: THREE.Object3D;
  /** Whether the bench is out. */
  isVisible(): boolean;
}

/**
 * Returns the side (-1 left, 1 right) of the hand that is not typing.
 *
 * @param typing Hand that pressed the field.
 * @returns Side sign.
 */
export function vrPanelFreeSide(typing: VrHandedness): number {
  return typing === 'right' ? -1 : 1;
}

/**
 * Turns a panel so its key face (+Y) looks straight at the eyes and its far
 * edge (-Z, where the display line is) points up: the poking hand comes from
 * below and in front, so it never covers the display.
 *
 * @param root Panel root (position already set).
 * @param eyes Eye point.
 */
export function vrPanelFaceEyes(root: THREE.Object3D, eyes: THREE.Vector3): void {
  const normal = eyes.clone().sub(root.position).normalize();
  const down = new THREE.Vector3(0, -1, 0).addScaledVector(normal, normal.y);
  if (down.lengthSq() < 1e-6) down.set(0, 0, 1);
  down.normalize();
  const right = new THREE.Vector3().crossVectors(normal, down);
  root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, normal, down));
}

/**
 * Places a panel when it opens, raised over the bench toward the free hand's
 * side (or ahead of the player without the bench), facing the eyes; then keeps
 * it fixed to the bench as the bench is carried, without swivelling with the
 * head, so the keys stay still under a fingertip.
 */
export class VrPanelPlacer {
  private readonly local = new THREE.Matrix4();
  private readonly inverse = new THREE.Matrix4();
  private anchor: THREE.Object3D | null = null;
  private isPending = false;

  /** Asks for a fresh placement on the next update. */
  request(): void {
    this.isPending = true;
  }

  /**
   * Places the panel (on request) or carries it with the bench.
   *
   * @param root Panel root.
   * @param eyes Eye point.
   * @param forward Flat view direction (unit).
   * @param bench Bench, or null.
   * @param typing Hand that pressed the field.
   */
  update(
    root: THREE.Object3D,
    eyes: THREE.Vector3,
    forward: THREE.Vector3,
    bench: VrPanelBench | null,
    typing: VrHandedness,
  ): void {
    if (this.isPending) this.place(root, eyes, forward, bench?.isVisible() ? bench.root : null, typing);
    if (!this.anchor) return;
    this.anchor.updateMatrixWorld(true);
    new THREE.Matrix4()
      .multiplyMatrices(this.anchor.matrixWorld, this.local)
      .decompose(root.position, root.quaternion, root.scale);
  }

  /**
   * Picks the spot and turn, and remembers them relative to the bench.
   *
   * @param root Panel root.
   * @param eyes Eye point.
   * @param forward Flat view direction (unit).
   * @param bench Bench root while the bench is out, else null.
   * @param typing Hand that pressed the field.
   */
  private place(
    root: THREE.Object3D,
    eyes: THREE.Vector3,
    forward: THREE.Vector3,
    bench: THREE.Object3D | null,
    typing: VrHandedness,
  ): void {
    this.isPending = false;
    this.anchor = bench;
    const side = vrPanelFreeSide(typing);
    if (bench) vrPanelBenchSpot(bench, side, root.position);
    else vrPanelAheadSpot(eyes, forward, side, root.position);
    vrPanelFaceEyes(root, eyes);
    root.scale.setScalar(1);
    if (!bench) return;
    bench.updateMatrixWorld(true);
    root.updateMatrix();
    this.local.multiplyMatrices(this.inverse.copy(bench.matrixWorld).invert(), root.matrix);
  }
}

/**
 * Finds the spot over the bench toward the free hand's side.
 *
 * @param bench Bench root.
 * @param side -1 left, 1 right.
 * @param out Receives the world spot.
 * @returns The spot.
 */
export function vrPanelBenchSpot(bench: THREE.Object3D, side: number, out: THREE.Vector3): THREE.Vector3 {
  bench.updateMatrixWorld(true);
  out.set(side * VR_PANEL_BENCH_SIDE, VR_WORKBENCH_TOP_HEIGHT + VR_PANEL_BENCH_RISE, VR_PANEL_BENCH_BACK);
  return out.applyMatrix4(bench.matrixWorld);
}

/**
 * Finds the spot ahead of the player toward the free hand's side.
 *
 * @param eyes Eye point.
 * @param forward Flat view direction (unit).
 * @param side -1 left, 1 right.
 * @param out Receives the world spot.
 * @returns The spot.
 */
export function vrPanelAheadSpot(
  eyes: THREE.Vector3,
  forward: THREE.Vector3,
  side: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const right = new THREE.Vector3(-forward.z, 0, forward.x);
  out
    .copy(eyes)
    .addScaledVector(forward, VR_PANEL_AHEAD)
    .addScaledVector(right, side * VR_PANEL_SIDE);
  out.y -= VR_PANEL_BELOW_EYES;
  return out;
}
