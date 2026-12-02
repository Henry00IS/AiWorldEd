import * as THREE from 'three';
import type { VrHand } from '@/vr/hands/vr_hand.js';

/**
 * A flat key panel the laser can press (the workbench, the number pad): the
 * laser stops on it, and the trigger presses the key under it instead of
 * clicking the scene behind.
 */
export interface VrPointerPanel {
  /**
   * Measures how far along the laser a key of the panel is.
   *
   * @param origin Laser origin (world).
   * @param direction Laser direction (world, unit).
   * @returns Distance in meters, or null when the laser misses every key.
   */
  rayHit(origin: THREE.Vector3, direction: THREE.Vector3): number | null;
  /**
   * Presses the key under the laser.
   *
   * @param origin Laser origin (world).
   * @param direction Laser direction (world, unit).
   * @param hand Laser hand (for haptics).
   */
  rayPress(origin: THREE.Vector3, direction: THREE.Vector3, hand: VrHand): void;
}

/** A key's footprint on its panel's top plane (panel space). */
export interface VrPointerPanelRect {
  x: number;
  z: number;
  width: number;
  depth: number;
}

/** Where the laser meets a panel key. */
export interface VrPointerPanelKeyHit {
  /** Key index. */
  index: number;
  /** Distance along the laser in meters. */
  distance: number;
}

const scratchInverse = new THREE.Matrix4();
const scratchOrigin = new THREE.Vector3();
const scratchDirection = new THREE.Vector3();

/**
 * Finds the key the laser points at on a flat panel whose keys face up (+Y) at
 * a given height in the panel's own space. Only the front side counts, so the
 * laser never presses a key from under the panel.
 *
 * @param root Panel root (its world matrix must be current; unscaled).
 * @param origin Laser origin (world).
 * @param direction Laser direction (world, unit).
 * @param top Height of the key tops in panel space.
 * @param rects Key footprints.
 * @returns Hit key, or null.
 */
export function vrPointerPanelKeyAt(
  root: THREE.Object3D,
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  top: number,
  rects: readonly VrPointerPanelRect[],
): VrPointerPanelKeyHit | null {
  scratchInverse.copy(root.matrixWorld).invert();
  const from = scratchOrigin.copy(origin).applyMatrix4(scratchInverse);
  const along = scratchDirection.copy(direction).transformDirection(scratchInverse);
  if (from.y <= top || along.y >= -1e-6) return null;
  const distance = (top - from.y) / along.y;
  const x = from.x + along.x * distance;
  const z = from.z + along.z * distance;
  const index = rects.findIndex(
    (rect) => Math.abs(x - rect.x) <= rect.width / 2 && Math.abs(z - rect.z) <= rect.depth / 2,
  );
  return index < 0 ? null : { index, distance };
}

/**
 * Finds the nearest key panel along the laser that is closer than the scene.
 *
 * @param panels Panels.
 * @param origin Laser origin (world).
 * @param direction Laser direction (world, unit).
 * @param sceneHit Scene hit distance, or null when the laser hits nothing.
 * @returns Panel and distance, or null.
 */
export function vrPointerPanelNearest(
  panels: readonly VrPointerPanel[],
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  sceneHit: number | null,
): { panel: VrPointerPanel; distance: number } | null {
  let best: { panel: VrPointerPanel; distance: number } | null = null;
  for (const panel of panels) {
    const distance = panel.rayHit(origin, direction);
    if (distance === null || (sceneHit !== null && distance > sceneHit)) continue;
    if (!best || distance < best.distance) best = { panel, distance };
  }
  return best;
}
