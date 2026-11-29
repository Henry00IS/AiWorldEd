import * as THREE from 'three';
import type { SolidCompiledPolygon } from '@/solid/algorithm/compile/solid_compiled_polygon.js';

/** Distance, in metres, within which compiled vertices count as one point. */
const SOLID_CSG_OPEN_EDGE_WELD = 1e-6;

/** Distance, in metres, within which a vertex counts as lying on an edge. */
const SOLID_CSG_OPEN_EDGE_ON_EDGE = 2e-6;

/** A welded vertex lying strictly inside an edge. */
interface SolidCsgOpenEdgeStop {
  along: number;
  id: number;
}

/** One piece of a polygon edge between two consecutive vertices lying on it. */
interface SolidCsgOpenEdgePiece {
  key: string;
  reverseKey: string;
  length: number;
}

/**
 * Returns the total length of compiled polygon edges that no polygon runs back
 * along: cracks and holes in what should be a closed surface. Edges are split
 * at every compiled vertex lying on them, so T-junctions do not count.
 *
 * @param polygons Compiled polygons of a union of closed brushes.
 * @returns Open edge length, in metres.
 */
export function solidCsgOpenEdgeLength(polygons: readonly SolidCompiledPolygon[]): number {
  const welded = solidCsgOpenEdgeWeld(polygons);
  const counts = new Map<string, number>();
  const pieces: SolidCsgOpenEdgePiece[] = [];
  for (const polygon of polygons) {
    polygon.vertices.forEach((start, index) => {
      const end = polygon.vertices[(index + 1) % polygon.vertices.length]!;
      for (const piece of solidCsgOpenEdgePieces(start, end, welded)) {
        pieces.push(piece);
        counts.set(piece.key, (counts.get(piece.key) ?? 0) + 1);
      }
    });
  }
  let open = 0;
  for (const piece of pieces) if ((counts.get(piece.reverseKey) ?? 0) === 0) open += piece.length;
  return open;
}

/**
 * Collects the distinct compiled vertices, merging those within the weld
 * distance of an earlier one.
 *
 * @param polygons Compiled polygons.
 * @returns Distinct vertices; a vertex's index is its welded id.
 */
function solidCsgOpenEdgeWeld(polygons: readonly SolidCompiledPolygon[]): THREE.Vector3[] {
  const welded: THREE.Vector3[] = [];
  for (const polygon of polygons) {
    for (const vertex of polygon.vertices) {
      if (solidCsgOpenEdgeWeldedId(vertex, welded) < 0) welded.push(vertex);
    }
  }
  return welded;
}

/**
 * Returns the welded id of a point, or -1 when no welded vertex is that close.
 *
 * @param point Point to look up.
 * @param welded Distinct vertices.
 * @returns Welded id, or -1.
 */
function solidCsgOpenEdgeWeldedId(point: THREE.Vector3, welded: readonly THREE.Vector3[]): number {
  return welded.findIndex((vertex) => vertex.distanceTo(point) <= SOLID_CSG_OPEN_EDGE_WELD);
}

/**
 * Splits one directed edge at every welded vertex lying on it.
 *
 * @param start Edge start.
 * @param end Edge end.
 * @param welded Distinct vertices.
 * @returns Directed pieces in order from start to end.
 */
function solidCsgOpenEdgePieces(
  start: THREE.Vector3,
  end: THREE.Vector3,
  welded: readonly THREE.Vector3[],
): SolidCsgOpenEdgePiece[] {
  const length = start.distanceTo(end);
  if (length <= SOLID_CSG_OPEN_EDGE_WELD) return [];
  const first = { along: 0, id: solidCsgOpenEdgeWeldedId(start, welded) };
  const last = { along: length, id: solidCsgOpenEdgeWeldedId(end, welded) };
  const stops = [first, ...solidCsgOpenEdgeStops(start, end, length, welded), last];
  return stops.slice(1).map((stop, index) => {
    const previous = stops[index]!;
    return {
      key: `${previous.id}>${stop.id}`,
      reverseKey: `${stop.id}>${previous.id}`,
      length: stop.along - previous.along,
    };
  });
}

/**
 * Returns the welded vertices lying strictly inside an edge, sorted from its
 * start.
 *
 * @param start Edge start.
 * @param end Edge end.
 * @param length Edge length.
 * @param welded Distinct vertices.
 * @returns Stops along the edge.
 */
function solidCsgOpenEdgeStops(
  start: THREE.Vector3,
  end: THREE.Vector3,
  length: number,
  welded: readonly THREE.Vector3[],
): SolidCsgOpenEdgeStop[] {
  const direction = end.clone().sub(start).divideScalar(length);
  const offset = new THREE.Vector3();
  const stops: SolidCsgOpenEdgeStop[] = [];
  welded.forEach((vertex, id) => {
    offset.subVectors(vertex, start);
    const along = offset.dot(direction);
    if (along <= SOLID_CSG_OPEN_EDGE_WELD || along >= length - SOLID_CSG_OPEN_EDGE_WELD) return;
    if (offset.addScaledVector(direction, -along).length() < SOLID_CSG_OPEN_EDGE_ON_EDGE) stops.push({ along, id });
  });
  return stops.sort((left, right) => left.along - right.along);
}
