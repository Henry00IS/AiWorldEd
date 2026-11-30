import * as THREE from 'three';
import { SeamCornerGrid } from './seam_corner_grid.js';
import { SEAM_CORNER_SNAP_DISTANCE, SEAM_CORNER_SNAP_STEPS } from './seam_constants.js';

/** Values stored per corner entry in a grid cell. */
const SEAM_SNAP_ENTRY_STRIDE = 4;

/**
 * Moves every output corner onto one representative of the filed corners near
 * it: the smallest by x, then y, then z, within the snap distance. The choice
 * only depends on which corners are filed, so neighbouring polygons that end at
 * almost the same point end at exactly the same point.
 */
export class SeamCornerSnapper {
  private readonly distanceSquared: number;
  private bestX = 0;
  private bestY = 0;
  private bestZ = 0;

  /**
   * Creates a snapper reading corners from a grid.
   *
   * @param grid Corner grid; its reach must be at least the snap distance.
   * @param distance Largest distance a corner moves in one step.
   */
  constructor(
    private readonly grid: SeamCornerGrid,
    distance: number = SEAM_CORNER_SNAP_DISTANCE,
  ) {
    this.distanceSquared = distance * distance;
  }

  /**
   * Returns the representative of a point: the representative of the
   * representative, and so on, so corners chained closer than the snap distance
   * all end on the same corner.
   *
   * @param point Corner position.
   * @returns The point itself when it is its own representative, else a new
   *   vector at the representative.
   */
  snap(point: THREE.Vector3): THREE.Vector3 {
    this.bestX = point.x;
    this.bestY = point.y;
    this.bestZ = point.z;
    for (let step = 0; step < SEAM_CORNER_SNAP_STEPS; step++) {
      if (!this.stepToSmallerCorner()) break;
    }
    if (this.bestX === point.x && this.bestY === point.y && this.bestZ === point.z) return point;
    return new THREE.Vector3(this.bestX, this.bestY, this.bestZ);
  }

  /**
   * Snaps every corner of an outline, leaving out a corner that lands on the
   * one before it.
   *
   * @param vertices Outline corners.
   * @returns The same outline when no corner moved, else a new snapped outline
   *   that may have fewer than three corners.
   */
  snapOutline(vertices: readonly THREE.Vector3[]): readonly THREE.Vector3[] {
    let snapped: THREE.Vector3[] | null = null;
    for (let index = 0; index < vertices.length; index++) {
      const vertex = vertices[index]!;
      const moved = this.snap(vertex);
      if (moved === vertex && !snapped) continue;
      snapped ??= vertices.slice(0, index);
      const previous = snapped[snapped.length - 1];
      if (!previous || !previous.equals(moved)) snapped.push(moved);
    }
    if (!snapped) return vertices;
    while (snapped.length > 1 && snapped[0]!.equals(snapped[snapped.length - 1]!)) snapped.pop();
    return snapped;
  }

  /**
   * Moves the best corner to the smallest filed corner within the snap distance
   * of it.
   *
   * @returns True when it moved.
   */
  private stepToSmallerCorner(): boolean {
    const pointX = this.bestX;
    const pointY = this.bestY;
    const pointZ = this.bestZ;
    const entries = this.grid.cornersNear(pointX, pointY, pointZ);
    for (let entry = 0; entry < entries.length; entry += SEAM_SNAP_ENTRY_STRIDE) {
      const x = entries[entry]!;
      const y = entries[entry + 1]!;
      const z = entries[entry + 2]!;
      if (!seamCornerBefore(x, y, z, this.bestX, this.bestY, this.bestZ)) continue;
      if (seamDistanceSquared(x - pointX, y - pointY, z - pointZ) > this.distanceSquared) continue;
      this.bestX = x;
      this.bestY = y;
      this.bestZ = z;
    }
    return this.bestX !== pointX || this.bestY !== pointY || this.bestZ !== pointZ;
  }
}

/**
 * Whether one corner sorts before another by x, then y, then z.
 *
 * @param x First x.
 * @param y First y.
 * @param z First z.
 * @param otherX Second x.
 * @param otherY Second y.
 * @param otherZ Second z.
 * @returns True when the first is smaller.
 */
function seamCornerBefore(x: number, y: number, z: number, otherX: number, otherY: number, otherZ: number): boolean {
  if (x !== otherX) return x < otherX;
  if (y !== otherY) return y < otherY;
  return z < otherZ;
}

/**
 * Squared length of an offset.
 *
 * @param x Offset x.
 * @param y Offset y.
 * @param z Offset z.
 * @returns Squared length.
 */
function seamDistanceSquared(x: number, y: number, z: number): number {
  return x * x + y * y + z * z;
}
