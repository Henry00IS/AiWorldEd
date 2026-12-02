import { CsgBspNode } from './csg_bsp_node.js';
import { CsgOperation } from './csg_operation.js';
import { CsgPolygon } from './csg_polygon.js';

/**
 * Computes the polygon soup of a boolean operation with BSP trees. Polygons
 * without area are skipped and the inputs are left untouched.
 *
 * @param polygonsA Polygons of solid A (kept for subtract).
 * @param polygonsB Polygons of solid B (the cutter for subtract).
 * @param operation Boolean operation.
 * @returns Resulting polygons.
 */
export function csgBooleanPolygonsOperate(
  polygonsA: CsgPolygon[],
  polygonsB: CsgPolygon[],
  operation: CsgOperation,
): CsgPolygon[] {
  const a = new CsgBspNode(csgBooleanPolygonsWithArea(polygonsA));
  const b = new CsgBspNode(csgBooleanPolygonsWithArea(polygonsB));
  if (operation === CsgOperation.UNION) return csgBooleanPolygonsUnion(a, b);
  if (operation === CsgOperation.SUBTRACT) return csgBooleanPolygonsSubtract(a, b);
  return csgBooleanPolygonsIntersect(a, b);
}

/**
 * Copies the polygons that enclose an area.
 *
 * @param polygons Input polygons.
 * @returns Clones of the polygons with area.
 */
function csgBooleanPolygonsWithArea(polygons: CsgPolygon[]): CsgPolygon[] {
  return polygons.filter((polygon) => polygon.hasArea()).map((polygon) => polygon.clone());
}

/**
 * Computes A ∪ B.
 *
 * @param a BSP of solid A.
 * @param b BSP of solid B.
 * @returns Union polygons.
 */
function csgBooleanPolygonsUnion(a: CsgBspNode, b: CsgBspNode): CsgPolygon[] {
  a.clipTo(b);
  b.clipTo(a);
  b.invert();
  b.clipTo(a);
  b.invert();
  a.build(b.allPolygons());
  return a.allPolygons();
}

/**
 * Computes A − B.
 *
 * @param a BSP of solid A.
 * @param b BSP of solid B.
 * @returns Difference polygons.
 */
function csgBooleanPolygonsSubtract(a: CsgBspNode, b: CsgBspNode): CsgPolygon[] {
  a.invert();
  a.clipTo(b);
  b.clipTo(a);
  b.invert();
  b.clipTo(a);
  b.invert();
  a.build(b.allPolygons());
  a.invert();
  return a.allPolygons();
}

/**
 * Computes A ∩ B.
 *
 * @param a BSP of solid A.
 * @param b BSP of solid B.
 * @returns Intersection polygons.
 */
function csgBooleanPolygonsIntersect(a: CsgBspNode, b: CsgBspNode): CsgPolygon[] {
  a.invert();
  b.clipTo(a);
  b.invert();
  a.clipTo(b);
  b.clipTo(a);
  a.build(b.allPolygons());
  a.invert();
  return a.allPolygons();
}
