import * as THREE from 'three';
import { csgBooleanPolygonsOperate } from '@/csg/csg_boolean_polygons.js';
import { CsgOperation } from '@/csg/csg_operation.js';
import { CsgPolygon, type CsgCornerUv } from '@/csg/csg_polygon.js';
import { csgPolygonFanTriangulate } from '@/csg/csg_polygon_fan.js';
import {
  UTILS_EDGES_THRESHOLD_OUTLINE_DEGREES,
  UTILS_EDGES_THRESHOLD_SELECTION_DEGREES,
  utilsEdgesPositionsBuild,
} from '@/utils/utils_edges_positions_cache.js';

/** Crease angles whose outline edges the worker builds along with the result. */
export const CSG_BOOLEAN_WIRE_EDGE_THRESHOLDS: readonly number[] = [
  UTILS_EDGES_THRESHOLD_OUTLINE_DEGREES,
  UTILS_EDGES_THRESHOLD_SELECTION_DEGREES,
];

/** Outline edges of the result at one crease angle. */
export interface CsgBooleanWireEdges {
  thresholdDegrees: number;
  /** Segment endpoints in the space of the result positions. */
  positions: Float32Array;
}

/** A polygon soup as flat arrays a worker message can carry. */
export interface CsgBooleanWirePolygons {
  /** Xyz of every corner, polygon after polygon. */
  positions: Float64Array;
  /** Corner count of each polygon. */
  cornerCounts: Uint32Array;
  /** Source slot of each polygon. */
  sourceSlots: Int32Array;
  /** Uv of every corner; zero for polygons without texture coordinates. */
  uvs: Float64Array;
  /** 1 for each polygon that has texture coordinates. */
  hasUvs: Uint8Array;
}

/** Request to run one boolean operation. */
export interface CsgBooleanWireRequest {
  id: number;
  operation: CsgOperation;
  polygonsA: CsgBooleanWirePolygons;
  polygonsB: CsgBooleanWirePolygons;
}

/** Result triangles of one boolean operation, or null when it failed. */
export interface CsgBooleanWireReply {
  id: number;
  /** Xyz of every triangle corner, nine values per triangle. */
  positions: Float32Array | null;
  /** Source slot of the input polygon each triangle was cut from. */
  triangleSourceSlots: Int32Array | null;
  /** Flat-shading normal of every corner. */
  normals: Float32Array | null;
  /** Outline edges at each of {@link CSG_BOOLEAN_WIRE_EDGE_THRESHOLDS}. */
  edges: CsgBooleanWireEdges[];
}

/**
 * Flattens polygons for a worker message; each polygon's slot is its index plus
 * the offset.
 *
 * @param polygons Polygons to flatten.
 * @param slotOffset Slot of the first polygon.
 * @returns Flat polygon soup.
 */
export function csgBooleanWirePolygonsEncode(
  polygons: readonly CsgPolygon[],
  slotOffset: number,
): CsgBooleanWirePolygons {
  const cornerTotal = polygons.reduce((total, polygon) => total + polygon.getVertices().length, 0);
  const wire = csgBooleanWirePolygonsAllocate(polygons.length, cornerTotal);
  let corner = 0;
  polygons.forEach((polygon, index) => {
    wire.cornerCounts[index] = polygon.getVertices().length;
    wire.sourceSlots[index] = slotOffset + index;
    corner = csgBooleanWirePolygonCornersWrite(wire, index, polygon, corner);
  });
  return wire;
}

/**
 * Rebuilds polygons from a flat soup, keeping their slots.
 *
 * @param wire Flat polygon soup.
 * @returns Polygons without surface mappings.
 */
export function csgBooleanWirePolygonsDecode(wire: CsgBooleanWirePolygons): CsgPolygon[] {
  const polygons: CsgPolygon[] = [];
  let corner = 0;
  for (let index = 0; index < wire.cornerCounts.length; index++) {
    const count = wire.cornerCounts[index] ?? 0;
    const polygon = new CsgPolygon(
      csgBooleanWireCornersRead(wire.positions, corner, count),
      null,
      wire.hasUvs[index] === 1 ? csgBooleanWireUvsRead(wire.uvs, corner, count) : null,
    );
    polygon.setSourceSlot(wire.sourceSlots[index] ?? -1);
    polygons.push(polygon);
    corner += count;
  }
  return polygons;
}

/**
 * Runs a boolean request and triangulates the result.
 *
 * @param request Boolean request.
 * @returns Result triangles with their source slots.
 */
export function csgBooleanWireReplyBuild(request: CsgBooleanWireRequest): CsgBooleanWireReply {
  const result = csgBooleanPolygonsOperate(
    csgBooleanWirePolygonsDecode(request.polygonsA),
    csgBooleanWirePolygonsDecode(request.polygonsB),
    request.operation,
  );
  const triangles = csgPolygonFanTriangulate(result);
  const triangleSourceSlots = new Int32Array(triangles.triangleSourcePolygon.length);
  triangles.triangleSourcePolygon.forEach((polygonIndex, triangle) => {
    triangleSourceSlots[triangle] = result[polygonIndex]?.getSourceSlot() ?? -1;
  });
  const surface = csgBooleanWireSurfaceBuild(triangles.positions);
  return { id: request.id, positions: triangles.positions, triangleSourceSlots, ...surface };
}

/**
 * Builds the normals and outline edges of result triangles.
 *
 * @param positions Triangle corners.
 * @returns Normals and edges at each crease angle.
 */
function csgBooleanWireSurfaceBuild(positions: Float32Array): Pick<CsgBooleanWireReply, 'normals' | 'edges'> {
  if (positions.length === 0) return { normals: null, edges: [] };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal').array as Float32Array;
  const edges = CSG_BOOLEAN_WIRE_EDGE_THRESHOLDS.map((thresholdDegrees) => ({
    thresholdDegrees,
    positions: utilsEdgesPositionsBuild(geometry, thresholdDegrees),
  }));
  return { normals, edges };
}

/**
 * Lists the buffers of a reply so they move to the main thread without a copy.
 *
 * @param reply Boolean reply.
 * @returns Buffers to transfer.
 */
export function csgBooleanWireReplyTransferables(reply: CsgBooleanWireReply): ArrayBuffer[] {
  const arrays = [
    reply.positions,
    reply.triangleSourceSlots,
    reply.normals,
    ...reply.edges.map((edge) => edge.positions),
  ];
  return arrays.flatMap((array) => (array === null ? [] : [array.buffer as ArrayBuffer]));
}

/**
 * Lists the buffers of a request so they move to the worker without a copy.
 *
 * @param request Boolean request.
 * @returns Buffers to transfer.
 */
export function csgBooleanWireRequestTransferables(request: CsgBooleanWireRequest): ArrayBuffer[] {
  return [request.polygonsA, request.polygonsB].flatMap((wire) =>
    [wire.positions, wire.cornerCounts, wire.sourceSlots, wire.uvs, wire.hasUvs].map(
      (array) => array.buffer as ArrayBuffer,
    ),
  );
}

/**
 * Allocates a flat soup.
 *
 * @param polygonCount Number of polygons.
 * @param cornerTotal Number of corners of all polygons.
 * @returns Zeroed soup.
 */
function csgBooleanWirePolygonsAllocate(polygonCount: number, cornerTotal: number): CsgBooleanWirePolygons {
  return {
    positions: new Float64Array(cornerTotal * 3),
    cornerCounts: new Uint32Array(polygonCount),
    sourceSlots: new Int32Array(polygonCount),
    uvs: new Float64Array(cornerTotal * 2),
    hasUvs: new Uint8Array(polygonCount),
  };
}

/**
 * Writes one polygon's corners and texture coordinates.
 *
 * @param wire Soup being filled.
 * @param index Polygon index.
 * @param polygon Polygon to write.
 * @param firstCorner Index of the polygon's first corner in the soup.
 * @returns Index of the next polygon's first corner.
 */
function csgBooleanWirePolygonCornersWrite(
  wire: CsgBooleanWirePolygons,
  index: number,
  polygon: CsgPolygon,
  firstCorner: number,
): number {
  const uvs = polygon.getUvs();
  wire.hasUvs[index] = uvs === null ? 0 : 1;
  let corner = firstCorner;
  polygon.getVertices().forEach((vertex, cornerIndex) => {
    vertex.toArray(wire.positions, corner * 3);
    const uv = uvs?.[cornerIndex];
    if (uv !== undefined) wire.uvs.set(uv, corner * 2);
    corner += 1;
  });
  return corner;
}

/**
 * Reads polygon corners.
 *
 * @param positions Flat corner positions.
 * @param firstCorner Index of the first corner.
 * @param count Number of corners.
 * @returns Corner points.
 */
function csgBooleanWireCornersRead(positions: Float64Array, firstCorner: number, count: number): THREE.Vector3[] {
  const corners: THREE.Vector3[] = [];
  for (let corner = firstCorner; corner < firstCorner + count; corner++) {
    corners.push(new THREE.Vector3().fromArray(positions, corner * 3));
  }
  return corners;
}

/**
 * Reads polygon texture coordinates.
 *
 * @param uvs Flat texture coordinates.
 * @param firstCorner Index of the first corner.
 * @param count Number of corners.
 * @returns Texture coordinate of each corner.
 */
function csgBooleanWireUvsRead(uvs: Float64Array, firstCorner: number, count: number): CsgCornerUv[] {
  const corners: CsgCornerUv[] = [];
  for (let corner = firstCorner; corner < firstCorner + count; corner++) {
    corners.push([uvs[corner * 2] ?? 0, uvs[corner * 2 + 1] ?? 0]);
  }
  return corners;
}
