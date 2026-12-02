import { CsgPolygon } from './csg_polygon.js';

/**
 * Triangles of a polygon soup: three corners each, and the polygon each came
 * from.
 */
export interface CsgPolygonFanTriangles {
  /** Xyz of every triangle corner, nine values per triangle. */
  positions: Float32Array;
  /** Index into the polygon list of the polygon each triangle came from. */
  triangleSourcePolygon: Int32Array;
}

/**
 * Fan-triangulates every polygon of a soup from its first corner.
 *
 * @param polygons Convex polygons.
 * @returns Triangle corners and their source polygons.
 */
export function csgPolygonFanTriangulate(polygons: readonly CsgPolygon[]): CsgPolygonFanTriangles {
  const triangleCount = csgPolygonFanTriangleCount(polygons);
  const positions = new Float32Array(triangleCount * 9);
  const triangleSourcePolygon = new Int32Array(triangleCount);
  let triangle = 0;
  polygons.forEach((polygon, polygonIndex) => {
    const vertices = polygon.getVertices();
    for (let corner = 1; corner + 1 < vertices.length; corner++) {
      csgPolygonFanTriangleWrite(positions, triangle, vertices, corner);
      triangleSourcePolygon[triangle] = polygonIndex;
      triangle += 1;
    }
  });
  return { positions, triangleSourcePolygon };
}

/**
 * Counts the fan triangles of a soup.
 *
 * @param polygons Convex polygons.
 * @returns Number of triangles.
 */
function csgPolygonFanTriangleCount(polygons: readonly CsgPolygon[]): number {
  let count = 0;
  for (const polygon of polygons) count += Math.max(0, polygon.getVertices().length - 2);
  return count;
}

/**
 * Writes one fan triangle (first corner, corner, next corner).
 *
 * @param positions Output corners.
 * @param triangle Triangle index.
 * @param vertices Polygon corners.
 * @param corner Second corner of the triangle.
 */
function csgPolygonFanTriangleWrite(
  positions: Float32Array,
  triangle: number,
  vertices: readonly { x: number; y: number; z: number }[],
  corner: number,
): void {
  const corners = [vertices[0], vertices[corner], vertices[corner + 1]];
  let offset = triangle * 9;
  for (const vertex of corners) {
    if (vertex === undefined) continue;
    positions[offset] = vertex.x;
    positions[offset + 1] = vertex.y;
    positions[offset + 2] = vertex.z;
    offset += 3;
  }
}
