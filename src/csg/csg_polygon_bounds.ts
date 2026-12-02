import type * as THREE from 'three';

/**
 * Relative slack added to every bound test so floating-point rounding in the
 * vertex distances can never flip a class the bound decided.
 */
export const CSG_BOUND_RELATIVE_SLACK = 1e-9;

/**
 * Sphere around every corner of one polygon, used to class the whole polygon
 * against a plane with one distance when no corner can be near the plane.
 */
export class CsgPolygonBounds {
  readonly centerX: number;
  readonly centerY: number;
  readonly centerZ: number;
  readonly radius: number;
  readonly slack: number;

  /**
   * Bounds the given corners.
   *
   * @param vertices Polygon corners.
   */
  constructor(vertices: readonly THREE.Vector3[]) {
    const center = csgPolygonBoundsCenter(vertices);
    this.centerX = center[0];
    this.centerY = center[1];
    this.centerZ = center[2];
    this.radius = csgPolygonBoundsRadius(vertices, center);
    const scale = Math.abs(this.centerX) + Math.abs(this.centerY) + Math.abs(this.centerZ) + this.radius;
    this.slack = CSG_BOUND_RELATIVE_SLACK * (1 + scale);
  }
}

/**
 * Averages the corners.
 *
 * @param vertices Polygon corners.
 * @returns Center as x, y, z.
 */
function csgPolygonBoundsCenter(vertices: readonly THREE.Vector3[]): [number, number, number] {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const vertex of vertices) {
    x += vertex.x;
    y += vertex.y;
    z += vertex.z;
  }
  const count = Math.max(1, vertices.length);
  return [x / count, y / count, z / count];
}

/**
 * Returns the largest corner distance from the center.
 *
 * @param vertices Polygon corners.
 * @param center Center as x, y, z.
 * @returns Radius that reaches every corner.
 */
function csgPolygonBoundsRadius(vertices: readonly THREE.Vector3[], center: readonly number[]): number {
  let largest = 0;
  for (const vertex of vertices) {
    const dx = vertex.x - center[0]!;
    const dy = vertex.y - center[1]!;
    const dz = vertex.z - center[2]!;
    largest = Math.max(largest, dx * dx + dy * dy + dz * dz);
  }
  return Math.sqrt(largest);
}
