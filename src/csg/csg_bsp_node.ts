import * as THREE from 'three';
import { CsgPolygon, type CsgCornerUv } from './csg_polygon.js';
import { CSG_BOUND_RELATIVE_SLACK } from './csg_polygon_bounds.js';
import { CsgBspSkipRegion, type CsgBspSkipPoint } from './csg_bsp_skip_region.js';

/** One corner of a polygon being split: where it is and its texture coordinate. */
interface CsgBspCorner {
  vertex: THREE.Vector3;
  uv: CsgCornerUv | null;
}

/** Corners gathered for one side of a split. */
interface CsgBspCorners {
  vertices: THREE.Vector3[];
  uvs: (CsgCornerUv | null)[];
}

/**
 * Adds a corner to one side of a split.
 *
 * @param side Corners of that side.
 * @param corner Corner to add, copied.
 */
function csgBspCornerPush(side: CsgBspCorners, corner: CsgBspCorner): void {
  side.vertices.push(corner.vertex.clone());
  side.uvs.push(corner.uv);
}

/**
 * Turns one side of a split into a polygon, keeping the source's mapping and
 * texture coordinates; a side with no area is dropped.
 *
 * @param into List the piece goes to.
 * @param side Corners of that side.
 * @param source Polygon that was split.
 */
function csgBspPiecePush(into: CsgPolygon[], side: CsgBspCorners, source: CsgPolygon): void {
  if (side.vertices.length < 3) return;
  const uvs = side.uvs.every((uv) => uv !== null) ? (side.uvs as CsgCornerUv[]) : null;
  const piece = new CsgPolygon(side.vertices, source.getSurfaceMapping(), uvs);
  if (piece.hasArea()) into.push(piece);
}

/** Vertex classification codes for plane splitting. */
const COPLANAR = 0;
const FRONT = 1;
const BACK = 2;
const SPANNING = 3;

/**
 * Vertex classes of the polygon being split, reused across splits; a split
 * reads them right after they are written and nothing runs in between.
 */
let csgBspVertexTypes = new Uint8Array(64);

/**
 * Returns the shared vertex class scratch, grown to hold a polygon's vertices.
 *
 * @param vertexCount Vertex count of the polygon.
 * @returns Scratch with room for that many classes.
 */
function csgBspVertexTypesFor(vertexCount: number): Uint8Array {
  if (csgBspVertexTypes.length < vertexCount) csgBspVertexTypes = new Uint8Array(vertexCount * 2);
  return csgBspVertexTypes;
}

/**
 * Appends every polygon of a list to another list, in order.
 *
 * @param into Destination list.
 * @param polygons Polygons to append.
 */
function csgBspAppendAll(into: CsgPolygon[], polygons: readonly CsgPolygon[]): void {
  for (let index = 0; index < polygons.length; index++) into.push(polygons[index]!);
}

/**
 * Counts changes to the shape of any BSP tree. Skip regions remember the count
 * they were built at and are rebuilt once it moves on.
 */
let csgBspTreeGeneration = 0;

/** Front pieces from one split of a lone polygon, reused between splits. */
const csgBspLoneFront: CsgPolygon[] = [];

/** Back pieces from one split of a lone polygon, reused between splits. */
const csgBspLoneBack: CsgPolygon[] = [];

/**
 * Binary space partitioning node used for CSG boolean operations. Adapted from
 * the classic open-source CSG.js algorithm for convex brush work. It builds the
 * same trees and returns the same polygons in the same order as that algorithm,
 * but skips work whose result is already certain: polygons whose bounding
 * sphere clears a plane are classed with one distance, and polygons that fit
 * inside a ball clear of a whole spine of planes skip the spine.
 */
export class CsgBspNode {
  private planeNormal: THREE.Vector3 | null;
  private planeConstant: number;
  private front: CsgBspNode | null;
  private back: CsgBspNode | null;
  private polygons: CsgPolygon[];
  private epsilon: number;
  private planeSlack: number;
  private anchor: CsgBspSkipPoint;
  private backSkip: CsgBspSkipRegion | null = null;
  private frontSkip: CsgBspSkipRegion | null = null;
  private frontOnly = false;
  private backSpineEnd: CsgBspNode | null = null;
  private frontSpineEnd: CsgBspNode | null = null;
  private skipGeneration = -1;

  /**
   * Creates a BSP node optionally built from polygons.
   *
   * @param polygons Optional initial polygons for this subtree.
   * @param epsilon Plane thickness epsilon.
   */
  constructor(polygons: CsgPolygon[] = [], epsilon: number = 1e-5) {
    this.planeNormal = null;
    this.planeConstant = 0;
    this.front = null;
    this.back = null;
    this.polygons = [];
    this.epsilon = epsilon;
    this.planeSlack = 0;
    this.anchor = { x: 0, y: 0, z: 0 };
    if (polygons.length > 0) {
      this.build(polygons);
    }
  }

  /**
   * Returns a deep clone of this BSP subtree.
   *
   * @returns A cloned BSP node.
   */
  clone(): CsgBspNode {
    const node = new CsgBspNode([], this.epsilon);
    if (this.planeNormal) {
      node.planeNormal = this.planeNormal.clone();
      node.planeConstant = this.planeConstant;
      node.planeSlack = this.planeSlack;
      node.anchor = { ...this.anchor };
    }
    node.front = this.front ? this.front.clone() : null;
    node.back = this.back ? this.back.clone() : null;
    node.polygons = this.polygons.map((polygon) => polygon.clone());
    return node;
  }

  /** Inverts the solid by flipping all planes and polygons and swapping sides. */
  invert(): void {
    csgBspTreeGeneration++;
    this.polygons.forEach((polygon) => polygon.flip());
    if (this.planeNormal) {
      this.planeNormal.negate();
      this.planeConstant = -this.planeConstant;
    }
    if (this.front) this.front.invert();
    if (this.back) this.back.invert();
    const swap = this.front;
    this.front = this.back;
    this.back = swap;
  }

  /**
   * Recursively removes all polygons in this solid that are inside the other
   * solid.
   *
   * @param bsp The clipping BSP solid.
   */
  clipTo(bsp: CsgBspNode): void {
    this.polygons = bsp.clipPolygons(this.polygons);
    if (this.front) this.front.clipTo(bsp);
    if (this.back) this.back.clipTo(bsp);
  }

  /**
   * Collects all polygons in this BSP tree.
   *
   * @returns All polygons stored in the tree.
   */
  allPolygons(): CsgPolygon[] {
    const list: CsgPolygon[] = [];
    this.appendAllPolygons(list);
    return list;
  }

  /**
   * Appends this node's polygons, then the front subtree's, then the back
   * subtree's.
   *
   * @param list Destination list.
   */
  private appendAllPolygons(list: CsgPolygon[]): void {
    csgBspAppendAll(list, this.polygons);
    if (this.front) this.front.appendAllPolygons(list);
    if (this.back) this.back.appendAllPolygons(list);
  }

  /**
   * Builds this node from a list of polygons. Inserting the polygons one at a
   * time in list order gives the same tree as splitting the whole list level by
   * level: every subtree receives the same pieces in the same order. Pieces
   * clear of a whole spine of planes that already existed jump to its end.
   *
   * @param polygons The polygons to insert.
   */
  build(polygons: CsgPolygon[]): void {
    if (polygons.length === 0) return;
    if (!this.planeNormal) this.takePlaneOf(polygons[0]!);
    if (this.skipGeneration !== csgBspTreeGeneration) this.prepareSkips(null, null);
    for (let index = 0; index < polygons.length; index++) this.insertPolygon(polygons[index]!);
    csgBspTreeGeneration++;
  }

  /**
   * Inserts one polygon: coplanar pieces stay at the node they meet, the others
   * descend, and a spanning polygon is split and both pieces go on.
   *
   * @param polygon The polygon to insert.
   */
  private insertPolygon(polygon: CsgPolygon): void {
    let node: CsgBspNode = this;
    for (;;) {
      if (!node.planeNormal) node.takePlaneOf(polygon);
      node = node.skipAlongSpines(polygon);
      const polygonType = node.classifyPolygon(polygon);
      if (polygonType === COPLANAR) {
        node.polygons.push(polygon);
        return;
      }
      if (polygonType === SPANNING) {
        node.insertSpanning(polygon);
        return;
      }
      node = node.childOn(polygonType === FRONT);
    }
  }

  /**
   * Splits a polygon that spans this node's plane, just classified into the
   * shared vertex classes, and inserts the front piece, then the back piece.
   *
   * @param polygon The spanning polygon.
   */
  private insertSpanning(polygon: CsgPolygon): void {
    const frontPieces: CsgPolygon[] = [];
    const backPieces: CsgPolygon[] = [];
    this.pushSpanningFragments(polygon, csgBspVertexTypes, frontPieces, backPieces);
    for (const piece of frontPieces) this.childOn(true).insertPolygon(piece);
    for (const piece of backPieces) this.childOn(false).insertPolygon(piece);
  }

  /**
   * Returns the child on one side, creating an empty one when missing.
   *
   * @param front True for the front child, false for the back child.
   * @returns The child node.
   */
  private childOn(front: boolean): CsgBspNode {
    if (front) return (this.front ??= new CsgBspNode([], this.epsilon));
    return (this.back ??= new CsgBspNode([], this.epsilon));
  }

  /**
   * Returns the last node of the spine a polygon is clear of all the way down,
   * or this node when it is clear of neither spine. The polygon gets the same
   * class at every node it passes over.
   *
   * @param polygon The polygon being inserted.
   * @returns Node to continue the insertion at.
   */
  private skipAlongSpines(polygon: CsgPolygon): CsgBspNode {
    if (this.skipGeneration !== csgBspTreeGeneration) return this;
    const bounds = polygon.getBounds();
    if (this.backSkip!.contains(bounds)) return this.backSpineEnd!;
    if (this.frontSkip!.contains(bounds)) return this.frontSpineEnd!;
    return this;
  }

  /**
   * Sets this node's plane to the plane of a polygon, and anchors the node at
   * the polygon's center.
   *
   * @param polygon The splitting polygon.
   */
  private takePlaneOf(polygon: CsgPolygon): void {
    this.planeNormal = polygon.getPlaneNormal().clone();
    this.planeConstant = polygon.getPlaneConstant();
    this.planeSlack = CSG_BOUND_RELATIVE_SLACK * (1 + Math.abs(this.planeConstant));
    const bounds = polygon.getBounds();
    this.anchor = { x: bounds.centerX, y: bounds.centerY, z: bounds.centerZ };
  }

  /**
   * Clips a list of polygons against this BSP solid, keeping exterior pieces.
   *
   * @param polygons The polygons to clip.
   * @returns Polygons remaining outside this solid.
   */
  clipPolygons(polygons: CsgPolygon[]): CsgPolygon[] {
    if (!this.planeNormal) return polygons.slice();
    if (this.skipGeneration !== csgBspTreeGeneration) this.prepareSkips(null, null);
    const kept: CsgPolygon[] = [];
    this.clipPolygonsInto(polygons, kept);
    return kept;
  }

  /**
   * Clips polygons against this subtree and appends the exterior pieces in the
   * same order {@link clipPolygons} returns them: front subtree first, then
   * back. An empty list stops at once, since no subtree can add to it.
   *
   * @param polygons The polygons to clip.
   * @param kept Destination for the exterior pieces.
   */
  private clipPolygonsInto(polygons: CsgPolygon[], kept: CsgPolygon[]): void {
    if (polygons.length === 0) return;
    if (this.frontOnly) {
      for (let index = 0; index < polygons.length; index++) this.walkFrontOnly(polygons[index]!, kept);
      return;
    }
    const frontList: CsgPolygon[] = [];
    const backList: CsgPolygon[] = [];
    for (let index = 0; index < polygons.length; index++) {
      const polygon = polygons[index]!;
      if (this.backSkip?.contains(polygon.getBounds())) continue;
      this.splitPolygon(polygon, frontList, backList, frontList, backList);
    }
    if (this.front) this.front.clipPolygonsInto(frontList, kept);
    else csgBspAppendAll(kept, frontList);
    if (this.back) this.back.clipPolygonsInto(backList, kept);
  }

  /**
   * Clips one polygon down a run of nodes with no back child, where clipping a
   * list keeps each polygon's surviving piece in list order, so polygons can go
   * one at a time. A polygon clear in front of every plane left in the run is
   * kept whole without testing the rest.
   *
   * @param polygon The polygon to clip.
   * @param kept Destination for the surviving piece.
   */
  private walkFrontOnly(polygon: CsgPolygon, kept: CsgPolygon[]): void {
    let node: CsgBspNode | null = this;
    let piece: CsgPolygon | undefined = polygon;
    while (node && piece) {
      if (node.frontSkip?.contains(piece.getBounds())) break;
      csgBspLoneFront.length = 0;
      csgBspLoneBack.length = 0;
      node.splitPolygon(piece, csgBspLoneFront, csgBspLoneBack, csgBspLoneFront, csgBspLoneBack);
      piece = csgBspLoneFront[0];
      node = node.front;
    }
    if (piece) kept.push(piece);
  }

  /**
   * Builds the skip regions of this subtree for the current tree shape. Each
   * spine shares one ball center, the average of its nodes' anchors.
   *
   * @param backCenter Center of the back spine this node continues, or null
   *   when the node starts one.
   * @param frontCenter Center of the front spine this node continues, or null
   *   when the node starts one.
   */
  private prepareSkips(backCenter: CsgBspSkipPoint | null, frontCenter: CsgBspSkipPoint | null): void {
    const backSpineCenter = backCenter ?? this.spineCenter(false);
    const frontSpineCenter = frontCenter ?? this.spineCenter(true);
    this.back?.prepareSkips(backSpineCenter, null);
    this.front?.prepareSkips(null, frontSpineCenter);
    const normal = this.planeNormal!;
    const backRest = this.back?.backSkip ?? null;
    const frontRest = this.front?.frontSkip ?? null;
    this.backSkip = new CsgBspSkipRegion(backSpineCenter, normal, this.planeConstant, -1, backRest, this.epsilon);
    this.frontSkip = new CsgBspSkipRegion(frontSpineCenter, normal, this.planeConstant, 1, frontRest, this.epsilon);
    this.frontOnly = !this.back && (!this.front || this.front.frontOnly);
    this.backSpineEnd = this.back?.backSpineEnd ?? this;
    this.frontSpineEnd = this.front?.frontSpineEnd ?? this;
    this.skipGeneration = csgBspTreeGeneration;
  }

  /**
   * Averages the anchors of the spine that starts at this node.
   *
   * @param towardFront True to follow front children, false for back ones.
   * @returns Center for the spine's skip regions.
   */
  private spineCenter(towardFront: boolean): CsgBspSkipPoint {
    const center = { x: 0, y: 0, z: 0 };
    let count = 0;
    for (let node: CsgBspNode | null = this; node; node = towardFront ? node.front : node.back) {
      center.x += node.anchor.x;
      center.y += node.anchor.y;
      center.z += node.anchor.z;
      count++;
    }
    return { x: center.x / count, y: center.y / count, z: center.z / count };
  }

  /**
   * Splits a polygon by this node's plane into coplanar/front/back lists.
   *
   * @param polygon The polygon to split.
   * @param coplanarFront Destination for coplanar front-facing polygons.
   * @param coplanarBack Destination for coplanar back-facing polygons.
   * @param front Destination for front fragments.
   * @param back Destination for back fragments.
   */
  private splitPolygon(
    polygon: CsgPolygon,
    coplanarFront: CsgPolygon[],
    coplanarBack: CsgPolygon[],
    front: CsgPolygon[],
    back: CsgPolygon[],
  ): void {
    if (!this.planeNormal) return;
    const polygonType = this.classifyPolygon(polygon);
    if (polygonType === COPLANAR) {
      if (this.planeNormal.dot(polygon.getPlaneNormal()) > 0) {
        coplanarFront.push(polygon);
      } else {
        coplanarBack.push(polygon);
      }
      return;
    }
    if (polygonType === FRONT) {
      front.push(polygon);
      return;
    }
    if (polygonType === BACK) {
      back.push(polygon);
      return;
    }
    this.pushSpanningFragments(polygon, csgBspVertexTypes, front, back);
  }

  /**
   * Classes a polygon against this node's plane. When its bounding sphere lies
   * clear of the plane the whole polygon gets the one class every corner would
   * get; otherwise each corner is classed into the shared
   * {@link csgBspVertexTypes} scratch, which a spanning split reads.
   *
   * @param polygon The polygon.
   * @returns The union of the vertex classes.
   */
  private classifyPolygon(polygon: CsgPolygon): number {
    const bounds = polygon.getBounds();
    const normal = this.planeNormal!;
    const centerDistance =
      normal.x * bounds.centerX + normal.y * bounds.centerY + normal.z * bounds.centerZ - this.planeConstant;
    const clearance = bounds.radius + this.epsilon + bounds.slack + this.planeSlack;
    if (centerDistance > clearance) return FRONT;
    if (centerDistance < -clearance) return BACK;
    return this.classifyVertices(polygon.getVertices());
  }

  /**
   * Classifies every vertex against this node's plane into the shared
   * {@link csgBspVertexTypes} scratch and combines the classes.
   *
   * @param vertices Polygon vertices.
   * @returns The union of the vertex classes.
   */
  private classifyVertices(vertices: readonly THREE.Vector3[]): number {
    const normal = this.planeNormal!;
    const normalX = normal.x;
    const normalY = normal.y;
    const normalZ = normal.z;
    const constant = this.planeConstant;
    const epsilon = this.epsilon;
    const types = csgBspVertexTypesFor(vertices.length);
    let polygonType = 0;
    for (let index = 0; index < vertices.length; index++) {
      const vertex = vertices[index]!;
      const distance = normalX * vertex.x + normalY * vertex.y + normalZ * vertex.z - constant;
      const type = distance > epsilon ? FRONT : distance < -epsilon ? BACK : COPLANAR;
      types[index] = type;
      polygonType |= type;
    }
    return polygonType;
  }

  /**
   * Splits a spanning polygon into front and back fragments.
   *
   * @param polygon The spanning polygon.
   * @param types Per-vertex classifications.
   * @param front Front fragment destination.
   * @param back Back fragment destination.
   */
  private pushSpanningFragments(
    polygon: CsgPolygon,
    types: ArrayLike<number>,
    front: CsgPolygon[],
    back: CsgPolygon[],
  ): void {
    const vertices = polygon.getVertices();
    const uvs = polygon.getUvs();
    const frontSide: CsgBspCorners = { vertices: [], uvs: [] };
    const backSide: CsgBspCorners = { vertices: [], uvs: [] };
    for (let index = 0; index < vertices.length; index++) {
      const next = (index + 1) % vertices.length;
      const type = types[index] ?? COPLANAR;
      const corner = { vertex: vertices[index] ?? new THREE.Vector3(), uv: uvs?.[index] ?? null };
      if (type !== BACK) csgBspCornerPush(frontSide, corner);
      if (type !== FRONT) csgBspCornerPush(backSide, corner);
      if ((type | (types[next] ?? COPLANAR)) !== SPANNING) continue;
      const crossing = this.intersectEdge(corner, { vertex: vertices[next] ?? corner.vertex, uv: uvs?.[next] ?? null });
      csgBspCornerPush(frontSide, crossing);
      csgBspCornerPush(backSide, crossing);
    }
    csgBspPiecePush(front, frontSide, polygon);
    csgBspPiecePush(back, backSide, polygon);
  }

  /**
   * Finds where an edge crosses this node's plane, blending the texture
   * coordinates of its ends when both have one.
   *
   * @param start Edge start.
   * @param end Edge end.
   * @returns The crossing corner.
   */
  private intersectEdge(start: CsgBspCorner, end: CsgBspCorner): CsgBspCorner {
    const normal = this.planeNormal ?? new THREE.Vector3();
    const startDistance = normal.dot(start.vertex) - this.planeConstant;
    const endDistance = normal.dot(end.vertex) - this.planeConstant;
    const t = startDistance / (startDistance - endDistance);
    const uv: CsgCornerUv | null =
      start.uv && end.uv
        ? [start.uv[0] + (end.uv[0] - start.uv[0]) * t, start.uv[1] + (end.uv[1] - start.uv[1]) * t]
        : null;
    return { vertex: start.vertex.clone().lerp(end.vertex, t), uv };
  }
}
