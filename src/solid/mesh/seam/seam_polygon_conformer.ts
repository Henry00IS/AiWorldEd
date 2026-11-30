import * as THREE from 'three';
import { SolidCompiledPolygon } from '@/solid/algorithm/compile/solid_compiled_polygon.js';
import { SeamEdgeCornerCollector } from './seam_edge_corner_collector.js';
import { SeamPolygonTriangulator } from './seam_polygon_triangulator.js';
import { SeamCornerSnapper } from './seam_corner_snapper.js';

/** Outline and triangle order of one polygon after corner insertion. */
export interface SeamConformedOutline {
  /** Polygon vertices with the inserted corners in place. */
  vertices: THREE.Vector3[];
  /** Flat local triangle corner indices into vertices. */
  triangleCorners: number[];
}

/**
 * Snaps a polygon's corners onto the corners neighbouring polygons share,
 * inserts the corners other polygons have on its edges into its outline and
 * triangulates the result, so neighbouring triangles share every vertex along a
 * seam.
 */
export class SeamPolygonConformer {
  private readonly triangulator = new SeamPolygonTriangulator();

  /**
   * Creates a conformer reading corners through a collector and a snapper.
   *
   * @param collector Finds corners lying inside an edge.
   * @param snapper Moves corners onto their shared representative.
   */
  constructor(
    private readonly collector: SeamEdgeCornerCollector,
    private readonly snapper: SeamCornerSnapper,
  ) {}

  /**
   * Conforms every polygon of one brush.
   *
   * @param polygons Brush polygons.
   * @returns One entry per polygon: null when nothing was inserted.
   */
  conformBrush(polygons: readonly SolidCompiledPolygon[]): Array<SeamConformedOutline | null> {
    const outlines: Array<SeamConformedOutline | null> = [];
    for (const polygon of polygons) outlines.push(this.conformPolygon(polygon.vertices));
    return outlines;
  }

  /**
   * Conforms one outline. An outline whose corners snap together into less than
   * an area keeps no triangles.
   *
   * @param vertices Polygon vertices.
   * @returns Conformed outline, or null when no corner moved or was inserted.
   */
  conformPolygon(vertices: readonly THREE.Vector3[]): SeamConformedOutline | null {
    if (vertices.length < 3) return null;
    const snapped = this.snapper.snapOutline(vertices);
    const conformed = this.insertEdgeCorners(snapped);
    if (snapped === vertices && conformed.length === vertices.length) return null;
    if (!this.triangulator.outlineHasArea(vertices)) return null;
    if (!this.triangulator.outlineHasArea(snapped)) return { vertices: snapped.slice(), triangleCorners: [] };
    return { vertices: conformed, triangleCorners: this.triangulator.triangulate(conformed) };
  }

  /**
   * Inserts the corners lying inside each edge of a snapped outline.
   *
   * @param outline Snapped outline.
   * @returns Outline with the inserted corners in place.
   */
  private insertEdgeCorners(outline: readonly THREE.Vector3[]): THREE.Vector3[] {
    const conformed: THREE.Vector3[] = [];
    for (let index = 0; index < outline.length; index++) {
      const start = outline[index]!;
      conformed.push(start, ...this.edgeCorners(start, outline[(index + 1) % outline.length]!, outline));
    }
    return conformed;
  }

  /**
   * Snapped corners to insert into one edge of a snapped outline, leaving out
   * corners that snap onto a corner the outline has already or onto the corner
   * before them.
   *
   * @param start Edge start.
   * @param end Edge end.
   * @param outline Snapped outline.
   * @returns Corners in order from start to end.
   */
  private edgeCorners(start: THREE.Vector3, end: THREE.Vector3, outline: readonly THREE.Vector3[]): THREE.Vector3[] {
    const corners: THREE.Vector3[] = [];
    for (const corner of this.collector.collect(start, end, outline)) {
      const snapped = this.snapper.snap(corner);
      const previous = corners[corners.length - 1];
      if (previous?.equals(snapped) || outline.some((vertex) => vertex.equals(snapped))) continue;
      corners.push(snapped);
    }
    return corners;
  }
}

/**
 * Whether two conform results of one brush insert exactly the same corners.
 *
 * @param previous Earlier result.
 * @param next New result.
 * @returns True when both are equal vertex for vertex.
 */
export function seamOutlinesEqual(
  previous: ReadonlyArray<SeamConformedOutline | null> | undefined,
  next: ReadonlyArray<SeamConformedOutline | null>,
): boolean {
  if (!previous || previous.length !== next.length) return false;
  for (let index = 0; index < next.length; index++) {
    if (!seamOutlineEqual(previous[index]!, next[index]!)) return false;
  }
  return true;
}

/**
 * Whether two single polygon conform results are equal.
 *
 * @param left First result.
 * @param right Second result.
 * @returns True when both are null or have identical vertices.
 */
function seamOutlineEqual(left: SeamConformedOutline | null, right: SeamConformedOutline | null): boolean {
  if (left === null || right === null) return left === right;
  if (left.vertices.length !== right.vertices.length) return false;
  for (let index = 0; index < left.vertices.length; index++) {
    if (!left.vertices[index]!.equals(right.vertices[index]!)) return false;
  }
  return true;
}
