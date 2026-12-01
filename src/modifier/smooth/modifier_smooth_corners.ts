import * as THREE from 'three';

/** Grid cell size of the corner hash, in metres. */
const MODIFIER_SMOOTH_CELL = 1e-3;

/** Largest distance at which two corners count as the same point, in metres. */
const MODIFIER_SMOOTH_WELD = 1e-4;

/**
 * Distance from a point within which a neighbouring cell is searched: twice the
 * weld distance, so rounding can never hide a corner that welds.
 */
const MODIFIER_SMOOTH_REACH = 2 * MODIFIER_SMOOTH_WELD;

/** A face meeting at a corner. */
export interface ModifierSmoothFace {
  /** Model-space outward normal. */
  normal: THREE.Vector3;
  /** Smoothing class; faces only smooth with faces of the same class. */
  smoothClass: number;
}

/** One welded corner and the faces meeting there. */
interface ModifierSmoothCorner {
  /** Model-space position. */
  point: THREE.Vector3;
  /** Faces meeting at the corner. */
  faces: ModifierSmoothFace[];
}

/**
 * Model-space corners of a smoothing group, welded across brushes so normals
 * blend across the pieces of one shape.
 */
export class ModifierSmoothCorners {
  private readonly cells = new Map<string, ModifierSmoothCorner[]>();

  /**
   * Adds a face at a corner.
   *
   * @param point Model-space corner.
   * @param face Face meeting there.
   */
  add(point: THREE.Vector3, face: ModifierSmoothFace): void {
    const found = this.find(point);
    if (found) {
      found.faces.push(face);
      return;
    }
    const key = this.cellKey(point, 0, 0, 0);
    const list = this.cells.get(key) ?? [];
    list.push({ point: point.clone(), faces: [face] });
    this.cells.set(key, list);
  }

  /**
   * Returns the faces meeting at a point.
   *
   * @param point Model-space point.
   * @returns Faces, or empty when the point is not a known corner.
   */
  facesAt(point: THREE.Vector3): readonly ModifierSmoothFace[] {
    return this.find(point)?.faces ?? [];
  }

  /**
   * Finds the welded corner at a point in its cell or a neighbouring one. A
   * neighbouring cell is only looked up when the point lies near enough to the
   * shared cell side for a corner across it to weld; cells are still visited in
   * the same order, so the same corner is found.
   *
   * @param point Model-space point.
   * @returns Corner, or undefined.
   */
  private find(point: THREE.Vector3): ModifierSmoothCorner | undefined {
    const cx = modifierSmoothCell(point.x);
    const cy = modifierSmoothCell(point.y);
    const cz = modifierSmoothCell(point.z);
    const x0 = modifierSmoothCell(point.x - MODIFIER_SMOOTH_REACH) < cx ? -1 : 0;
    const x1 = modifierSmoothCell(point.x + MODIFIER_SMOOTH_REACH) > cx ? 1 : 0;
    const y0 = modifierSmoothCell(point.y - MODIFIER_SMOOTH_REACH) < cy ? -1 : 0;
    const y1 = modifierSmoothCell(point.y + MODIFIER_SMOOTH_REACH) > cy ? 1 : 0;
    const z0 = modifierSmoothCell(point.z - MODIFIER_SMOOTH_REACH) < cz ? -1 : 0;
    const z1 = modifierSmoothCell(point.z + MODIFIER_SMOOTH_REACH) > cz ? 1 : 0;
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const list = this.cells.get(`${cx + x},${cy + y},${cz + z}`);
          if (!list) continue;
          const hit = list.find((corner) => corner.point.distanceTo(point) < MODIFIER_SMOOTH_WELD);
          if (hit) return hit;
        }
    return undefined;
  }

  /**
   * Returns the key of the cell holding a point, shifted by whole cells.
   *
   * @param point Point.
   * @param x Cell shift along X.
   * @param y Cell shift along Y.
   * @param z Cell shift along Z.
   * @returns Cell key.
   */
  private cellKey(point: THREE.Vector3, x: number, y: number, z: number): string {
    return `${modifierSmoothCell(point.x) + x},${modifierSmoothCell(point.y) + y},${modifierSmoothCell(point.z) + z}`;
  }
}

/**
 * Returns the corner hash cell index of one coordinate.
 *
 * @param value Coordinate, in metres.
 * @returns Cell index.
 */
function modifierSmoothCell(value: number): number {
  return Math.floor(value / MODIFIER_SMOOTH_CELL);
}
