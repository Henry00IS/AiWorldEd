import * as THREE from 'three';
import { SolidPlane } from '@/solid/brush/solid_plane.js';
import { SOLID_FAT_PLANE_EPSILON } from '@/solid/algorithm/math/solid_math_constants.js';
import { HashedVertexTable } from '@/solid/algorithm/spatial/hashed_vertex_table.js';
import { ConvexPolygonClipper, SQR_RING_DEDUPE_EPSILON } from './convex_polygon_clipper.js';
import type { SolidAlgorithmSurfaceLoop } from './solid_algorithm_surface_loop.js';

/** Scratch edge direction for building loop edge planes. */
const scratchEdge = new THREE.Vector3();
/** Scratch offset from an edge start to the loop centroid. */
const scratchToCentroid = new THREE.Vector3();
/** Scratch inward normal of one loop edge plane. */
const scratchPlaneNormal = new THREE.Vector3();
/** Scratch Newell normal of the fragment being split. */
const scratchFragmentNormal = new THREE.Vector3();

/**
 * Inward loop edge planes for the last fragment normal. The plane objects are
 * owned by the cache and rewritten in place when the normal changes, so they
 * must not be kept past the loop that is being applied.
 */
interface SolidLoopEdgePlaneCache {
  /** Start vertex of each non-degenerate loop edge. */
  starts: THREE.Vector3[];
  /** End vertex of each non-degenerate loop edge. */
  ends: THREE.Vector3[];
  /** Loop centroid, for inward orientation. */
  centroid: THREE.Vector3;
  /** Normal the planes were last written for, when {@link hasNormal}. */
  normal: THREE.Vector3;
  hasNormal: boolean;
  /** One plane per non-degenerate edge. */
  planes: SolidPlane[];
}

/**
 * Splits a convex face by bounded intersection loops using successive local
 * edge half-planes, welding clip vertices through a shared table.
 */
export class SolidAlgorithmLoopFaceSplitter {
  /**
   * Splits face vertices by every intersection loop on that face.
   *
   * @param faceVertices Ordered face polygon.
   * @param faceLoops Intersection loops on this face.
   * @param vertexTable Welder shared across faces of one brush.
   * @returns Non-empty convex fragments covering the face.
   */
  static splitByLoops(
    faceVertices: readonly THREE.Vector3[],
    faceLoops: readonly SolidAlgorithmSurfaceLoop[],
    vertexTable: HashedVertexTable,
  ): THREE.Vector3[][] {
    if (faceVertices.length < 3) {
      return [];
    }
    const seed = this.weldPolygon(faceVertices, vertexTable);
    if (faceLoops.length === 0) {
      return [seed];
    }
    let fragments: THREE.Vector3[][] = [seed];
    for (const loop of faceLoops) {
      if (loop.loopVertices.length < 3) {
        continue;
      }
      const weldedLoop = this.weldPolygon(loop.loopVertices, vertexTable);
      fragments = this.splitFragmentsByOneLoop(fragments, weldedLoop, vertexTable);
    }
    return fragments.filter((fragment) => fragment.length >= 3);
  }

  /**
   * Welds every vertex of a polygon into the shared table.
   *
   * @param polygon Source vertices.
   * @param vertexTable Welder.
   * @returns Ring of the stored welded vertices, shared with the table and
   *   other fragments, so they must never be mutated.
   */
  static weldPolygon(polygon: readonly THREE.Vector3[], vertexTable: HashedVertexTable): THREE.Vector3[] {
    const welded: THREE.Vector3[] = [];
    for (const vertex of polygon) {
      welded.push(vertexTable.weldShared(vertex));
    }
    return welded;
  }

  /**
   * Splits fragments that overlap a loop; leaves distant fragments unchanged.
   *
   * @param fragments Current face fragments.
   * @param loopVertices Welded convex loop vertices.
   * @param vertexTable Welder for clip intersections.
   * @returns Updated fragments.
   */
  static splitFragmentsByOneLoop(
    fragments: readonly THREE.Vector3[][],
    loopVertices: readonly THREE.Vector3[],
    vertexTable: HashedVertexTable,
  ): THREE.Vector3[][] {
    const loopBounds = this.loopBoundsExpanded(loopVertices);
    const next: THREE.Vector3[][] = [];
    const planeCache = this.newPlaneCache(loopVertices);
    for (const fragment of fragments) {
      if (!this.fragmentOverlapsBounds(fragment, loopBounds)) {
        next.push(fragment);
        continue;
      }
      const firstPiece = next.length;
      this.appendSplitByConvexLoop(fragment, loopVertices, vertexTable, next, planeCache);
      this.keepFragmentWhenUncut(fragment, next, firstPiece);
    }
    return next;
  }

  /**
   * Puts the original fragment object back when splitting it produced one piece
   * with exactly the same vertices, so unchanged fragments keep their identity
   * across splits.
   *
   * @param fragment Fragment that was split.
   * @param next Output list holding the pieces.
   * @param firstPiece Index of the first piece produced from the fragment.
   */
  private static keepFragmentWhenUncut(fragment: THREE.Vector3[], next: THREE.Vector3[][], firstPiece: number): void {
    const piece = next[firstPiece];
    if (next.length !== firstPiece + 1 || !piece || piece.length !== fragment.length) {
      return;
    }
    for (let index = 0; index < piece.length; index++) {
      const original = fragment[index];
      if (!original || !piece[index]?.equals(original)) return;
    }
    next[firstPiece] = fragment;
  }

  /**
   * Builds an expanded AABB around a loop for early rejection.
   *
   * @param loopVertices Loop vertices.
   * @returns Expanded bounds.
   */
  private static loopBoundsExpanded(loopVertices: readonly THREE.Vector3[]): THREE.Box3 {
    const loopBounds = new THREE.Box3().setFromPoints(loopVertices as THREE.Vector3[]);
    loopBounds.expandByScalar(SOLID_FAT_PLANE_EPSILON * 4);
    return loopBounds;
  }

  /**
   * Returns whether a fragment AABB overlaps loop bounds.
   *
   * @param fragment Fragment vertices.
   * @param loopBounds Loop AABB.
   * @returns True when bounds overlap.
   */
  private static fragmentOverlapsBounds(fragment: readonly THREE.Vector3[], loopBounds: THREE.Box3): boolean {
    if (fragment.length === 0) {
      return false;
    }
    return (
      this.axisOverlaps(fragment, 'x', loopBounds.min.x, loopBounds.max.x) &&
      this.axisOverlaps(fragment, 'y', loopBounds.min.y, loopBounds.max.y) &&
      this.axisOverlaps(fragment, 'z', loopBounds.min.z, loopBounds.max.z)
    );
  }

  /**
   * Returns whether the extent of a fragment along one axis overlaps an
   * interval, without allocating bounds.
   *
   * @param fragment Non-empty fragment vertices.
   * @param axis Axis to test.
   * @param low Interval start.
   * @param high Interval end.
   * @returns True when the closed extents overlap.
   */
  private static axisOverlaps(
    fragment: readonly THREE.Vector3[],
    axis: 'x' | 'y' | 'z',
    low: number,
    high: number,
  ): boolean {
    let fragmentLow = Infinity;
    let fragmentHigh = -Infinity;
    for (const vertex of fragment) {
      const value = vertex[axis];
      if (value < fragmentLow) fragmentLow = value;
      if (value > fragmentHigh) fragmentHigh = value;
    }
    return !(fragmentHigh < low || fragmentLow > high);
  }

  /**
   * Splits one fragment into inside-loop and outside-loop convex pieces.
   *
   * @param fragment Convex fragment.
   * @param loopVertices Convex loop.
   * @param vertexTable Welder.
   * @param next Output list.
   * @param planeCache Edge planes of the loop for the last fragment normal.
   */
  private static appendSplitByConvexLoop(
    fragment: readonly THREE.Vector3[],
    loopVertices: readonly THREE.Vector3[],
    vertexTable: HashedVertexTable,
    next: THREE.Vector3[][],
    planeCache: SolidLoopEdgePlaneCache,
  ): void {
    const edgePlanes = this.edgePlanesFor(this.polygonNormal(fragment, scratchFragmentNormal), planeCache);
    if (edgePlanes.length < 3) {
      next.push(this.weldPolygon(fragment, vertexTable));
      return;
    }
    const welded = this.weldPolygon(fragment, vertexTable);
    const firstCut = this.isCleanRing(welded) ? this.walkUniformPlanes(welded, edgePlanes, next) : 0;
    if (firstCut < 0) {
      return;
    }
    let remaining: THREE.Vector3[][] = [this.rotatedRing(welded, firstCut)];
    for (let index = firstCut; index < edgePlanes.length; index++) {
      remaining = this.clipRemainingPieces(remaining, edgePlanes[index] as SolidPlane, vertexTable, next);
    }
    for (const insidePiece of remaining) {
      next.push(insidePiece);
    }
  }

  /**
   * Walks the loop edge planes while the welded ring lies entirely on one side
   * of each. Such a clip only rotates a clean ring by one vertex, so the
   * rotations are counted instead of building a ring per plane. When the ring
   * is entirely outside a plane it is emitted as the single outside piece.
   *
   * @param welded Clean welded ring of the fragment.
   * @param edgePlanes Inward loop edge planes.
   * @param next Output list receiving a finished piece.
   * @returns Index of the first plane that cuts the ring (edgePlanes.length
   *   when none does), or -1 when the ring was emitted.
   */
  private static walkUniformPlanes(
    welded: THREE.Vector3[],
    edgePlanes: readonly SolidPlane[],
    next: THREE.Vector3[][],
  ): number {
    for (let index = 0; index < edgePlanes.length; index++) {
      const side = ConvexPolygonClipper.uniformSide(welded, edgePlanes[index] as SolidPlane, SOLID_FAT_PLANE_EPSILON);
      if (side === 0) {
        return index;
      }
      if (side > 0) {
        next.push(this.rotatedRing(welded, index + 1));
        return -1;
      }
    }
    return edgePlanes.length;
  }

  /**
   * Returns whether a ring has at least three vertices and no two cyclically
   * consecutive vertices within ring-dedupe distance, so the clipper's ring
   * cleanup leaves it unchanged.
   *
   * @param ring Ring vertices.
   * @returns True when the ring is clean.
   */
  private static isCleanRing(ring: readonly THREE.Vector3[]): boolean {
    if (ring.length < 3) {
      return false;
    }
    for (let index = 0; index < ring.length; index++) {
      const current = ring[index] as THREE.Vector3;
      const following = ring[(index + 1) % ring.length] as THREE.Vector3;
      if (current.distanceToSquared(following) < SQR_RING_DEDUPE_EPSILON) return false;
    }
    return true;
  }

  /**
   * Returns the ring starting at a given offset (offset 0 returns the ring).
   *
   * @param ring Ring vertices.
   * @param offset Number of vertices to rotate by.
   * @returns Rotated ring sharing the vertex objects.
   */
  private static rotatedRing(ring: THREE.Vector3[], offset: number): THREE.Vector3[] {
    const count = ring.length;
    if (offset % count === 0) {
      return ring;
    }
    const rotated: THREE.Vector3[] = [];
    for (let index = 0; index < count; index++) {
      rotated.push(ring[(index + offset) % count] as THREE.Vector3);
    }
    return rotated;
  }

  /**
   * Creates the plane cache of a loop: its non-degenerate edges and centroid,
   * which do not depend on the fragment normal.
   *
   * @param loopVertices Welded convex loop vertices.
   * @returns Cache with no planes written yet.
   */
  private static newPlaneCache(loopVertices: readonly THREE.Vector3[]): SolidLoopEdgePlaneCache {
    const starts: THREE.Vector3[] = [];
    const ends: THREE.Vector3[] = [];
    const count = loopVertices.length;
    for (let index = 0; index < count; index++) {
      const start = loopVertices[index];
      const end = loopVertices[(index + 1) % count];
      if (!start || !end) {
        continue;
      }
      if (scratchEdge.subVectors(end, start).lengthSq() < 1e-16) {
        continue;
      }
      starts.push(start);
      ends.push(end);
    }
    return {
      starts,
      ends,
      centroid: this.polygonCentroid(loopVertices),
      normal: new THREE.Vector3(),
      hasNormal: false,
      planes: [],
    };
  }

  /**
   * Returns the inward edge planes of a loop for a fragment normal, keeping the
   * planes of the previous fragment when its normal is exactly the same.
   *
   * @param faceNormal Fragment normal; copied when it differs from the cached
   *   one.
   * @param planeCache Planes built for the last normal, updated in place.
   * @returns Inward planes, valid until the next call.
   */
  private static edgePlanesFor(faceNormal: THREE.Vector3, planeCache: SolidLoopEdgePlaneCache): SolidPlane[] {
    if (planeCache.hasNormal && planeCache.normal.equals(faceNormal)) {
      return planeCache.planes;
    }
    planeCache.normal.copy(faceNormal);
    planeCache.hasNormal = true;
    this.writeInwardEdgePlanes(planeCache);
    return planeCache.planes;
  }

  /**
   * /** Clips each remaining inside piece by one loop edge plane.
   *
   * @param remaining Inside pieces still being cut.
   * @param plane Inward edge plane.
   * @param vertexTable Welder.
   * @param outsideAccumulator Receives outside pieces.
   * @returns New remaining inside pieces.
   */
  private static clipRemainingPieces(
    remaining: readonly THREE.Vector3[][],
    plane: SolidPlane,
    vertexTable: HashedVertexTable,
    outsideAccumulator: THREE.Vector3[][],
  ): THREE.Vector3[][] {
    const nextRemaining: THREE.Vector3[][] = [];
    for (const piece of remaining) {
      const clipped = ConvexPolygonClipper.clipWeldedByPlane(piece, plane, SOLID_FAT_PLANE_EPSILON, vertexTable);
      if (clipped.outside.length >= 3) {
        outsideAccumulator.push(clipped.outside);
      }
      if (clipped.inside.length >= 3) {
        nextRemaining.push(clipped.inside);
      }
    }
    return nextRemaining;
  }

  /**
   * Writes the inward half-plane of each loop edge (inside toward loop center)
   * for the cached normal into the cache's plane objects.
   *
   * @param planeCache Cache with its edges, centroid and normal set.
   */
  private static writeInwardEdgePlanes(planeCache: SolidLoopEdgePlaneCache): void {
    const { starts, ends, planes, centroid } = planeCache;
    for (let index = 0; index < starts.length; index++) {
      const start = starts[index] as THREE.Vector3;
      const edge = scratchEdge.subVectors(ends[index] as THREE.Vector3, start);
      const normal = scratchPlaneNormal.crossVectors(planeCache.normal, edge).normalize();
      if (normal.dot(scratchToCentroid.subVectors(centroid, start)) > 0) {
        normal.negate();
      }
      const offset = -normal.dot(start);
      const plane = planes[index];
      if (plane) {
        plane.reset(normal, offset);
      } else {
        planes.push(new SolidPlane(normal, offset));
      }
    }
  }

  /**
   * Polygon centroid.
   *
   * @param polygon Vertices.
   * @returns Centroid.
   */
  private static polygonCentroid(polygon: readonly THREE.Vector3[]): THREE.Vector3 {
    const centroid = new THREE.Vector3();
    for (const vertex of polygon) {
      centroid.add(vertex);
    }
    return centroid.multiplyScalar(1 / polygon.length);
  }

  /**
   * Newell normal for a polygon.
   *
   * @param polygon Vertices.
   * @param normal Vector the normal is written into.
   * @returns The same vector, now the unit normal.
   */
  private static polygonNormal(polygon: readonly THREE.Vector3[], normal: THREE.Vector3): THREE.Vector3 {
    normal.set(0, 0, 0);
    const count = polygon.length;
    for (let index = 0; index < count; index++) {
      const current = polygon[index];
      const next = polygon[(index + 1) % count];
      if (!current || !next) {
        continue;
      }
      normal.x += (current.y - next.y) * (current.z + next.z);
      normal.y += (current.z - next.z) * (current.x + next.x);
      normal.z += (current.x - next.x) * (current.y + next.y);
    }
    return normal.normalize();
  }
}
