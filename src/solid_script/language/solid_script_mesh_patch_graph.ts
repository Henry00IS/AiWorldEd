import { solidScriptMeshLoopArea, solidScriptMeshLoopCenter, type SolidScriptShapeMesh } from './solid_script_mesh.js';

/** Most cubes along the longest side of a mesh when patches are joined. */
const SOLID_SCRIPT_PATCH_CUBES_PER_SIDE_MAX = 65536;

/**
 * Cubes laid over a mesh: their edge, number of the first one and how many
 * along each axis.
 */
interface SolidScriptMeshCubeGrid {
  edge: number;
  first: readonly number[];
  counts: readonly number[];
}

/** Lists of numbers packed one after another, with where each list starts. */
export interface SolidScriptMeshPackedLists {
  /** Where list i starts in items; list i ends where list i + 1 starts. */
  starts: Int32Array;
  /** Every list's items, one list after another. */
  items: Int32Array;
}

/**
 * A mesh's surface as patches in flat number arrays for fast walks: each
 * patch's center and area vector, the patches next to it, the faces around each
 * point and the patch each face belongs to. The finest graph has one patch per
 * face; coarser ones join nearby patches facing the same way.
 */
export class SolidScriptMeshPatchGraph {
  /**
   * Builds the graph with one patch per face.
   *
   * @param mesh Mesh.
   * @returns Graph.
   */
  static fromFaces(mesh: SolidScriptShapeMesh): SolidScriptMeshPatchGraph {
    const centers = new Float64Array(mesh.faces.length * 3);
    const areas = new Float64Array(mesh.faces.length * 3);
    mesh.faces.forEach((face, faceIndex) =>
      SolidScriptMeshPatchGraph.faceMeasure(mesh, face, faceIndex, centers, areas),
    );
    const pointPatches = SolidScriptMeshPatchGraph.facesOfPoints(mesh);
    const facePatch = Int32Array.from(mesh.faces, (_face, faceIndex) => faceIndex);
    return new SolidScriptMeshPatchGraph(
      centers,
      areas,
      () => SolidScriptMeshPatchGraph.facesAcrossEdges(mesh, pointPatches),
      pointPatches,
      facePatch,
    );
  }

  /**
   * Writes a face's center and area vector.
   *
   * @param mesh Mesh.
   * @param face Face corners.
   * @param faceIndex Face number.
   * @param centers Face centers, three numbers per face.
   * @param areas Face area vectors, three numbers per face.
   */
  private static faceMeasure(
    mesh: SolidScriptShapeMesh,
    face: readonly number[],
    faceIndex: number,
    centers: Float64Array,
    areas: Float64Array,
  ): void {
    const center = solidScriptMeshLoopCenter(mesh.points, face);
    const area = solidScriptMeshLoopArea(mesh.points, face);
    const at = faceIndex * 3;
    centers[at] = center.x;
    centers[at + 1] = center.y;
    centers[at + 2] = center.z;
    areas[at] = area.x;
    areas[at + 1] = area.y;
    areas[at + 2] = area.z;
  }

  /**
   * Stores a graph's arrays.
   *
   * @param centers Patch centers, three numbers per patch.
   * @param areas Patch normals twice the patch's area long, three numbers per
   *   patch.
   * @param neighboursSource Patches next to each patch, or a function that
   *   finds them when first needed.
   * @param pointFaces Faces using each point.
   * @param facePatch Patch of each face.
   */
  constructor(
    readonly centers: Float64Array,
    readonly areas: Float64Array,
    private neighboursSource: SolidScriptMeshPackedLists | (() => SolidScriptMeshPackedLists),
    readonly pointFaces: SolidScriptMeshPackedLists,
    readonly facePatch: Int32Array,
  ) {}

  /** Patches next to each patch, found the first time they are asked for. */
  get neighbours(): SolidScriptMeshPackedLists {
    if (typeof this.neighboursSource === 'function') this.neighboursSource = this.neighboursSource();
    return this.neighboursSource;
  }

  /** Number of patches. */
  get patchCount(): number {
    return this.areas.length / 3;
  }

  /**
   * Builds a coarser graph: patches whose centers share a cube of the given
   * size and that face mostly the same way become one patch.
   *
   * @param cubeSize Edge of the cubes, in metres.
   * @returns Coarser graph.
   */
  coarser(cubeSize: number): SolidScriptMeshPatchGraph {
    const groups = this.groupsInCubes(cubeSize);
    const count = groups.reduce((highest, group) => Math.max(highest, group + 1), 0);
    const centers = new Float64Array(count * 3);
    const areas = new Float64Array(count * 3);
    const weights = new Float64Array(count);
    groups.forEach((group, patch) => this.patchAddTo(patch, group, centers, areas, weights));
    for (let group = 0; group < count; group++)
      for (let axis = 0; axis < 3; axis++)
        centers[group * 3 + axis] = (centers[group * 3 + axis] ?? 0) / (weights[group] || 1);
    const neighbours = SolidScriptMeshPatchGraph.listsPacked(this.groupNeighbours(groups, count));
    const facePatch = this.facePatch.map((patch) => groups[patch] ?? 0);
    return new SolidScriptMeshPatchGraph(centers, areas, neighbours, this.pointFaces, facePatch);
  }

  /**
   * Number of the coarser patch every patch joins.
   *
   * @param cubeSize Edge of the cubes, in metres.
   * @returns Group per patch, counting from 0.
   */
  private groupsInCubes(cubeSize: number): Int32Array {
    const grid = this.cubeGrid(cubeSize);
    const keys = new Map<number, number>();
    const groups = new Int32Array(this.patchCount);
    for (let patch = 0; patch < this.patchCount; patch++) {
      const key = this.cubeKey(patch, grid);
      const group = keys.get(key) ?? keys.size;
      keys.set(key, group);
      groups[patch] = group;
    }
    return groups;
  }

  /**
   * Where cubes of a size start, and how many fit along each axis around the
   * patch centers; cubes are made no smaller than a 65536th of the longest side
   * so the numbers stay whole.
   *
   * @param cubeSize Wanted edge of the cubes, in metres.
   * @returns Edge, number of the first cube and count of cubes per axis.
   */
  private cubeGrid(cubeSize: number): SolidScriptMeshCubeGrid {
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let at = 0; at < this.centers.length; at++) {
      low[at % 3] = Math.min(low[at % 3] ?? 0, this.centers[at] ?? 0);
      high[at % 3] = Math.max(high[at % 3] ?? 0, this.centers[at] ?? 0);
    }
    const longest = Math.max(...high.map((value, axis) => value - (low[axis] ?? 0)));
    const edge = Math.max(cubeSize, longest / SOLID_SCRIPT_PATCH_CUBES_PER_SIDE_MAX, Number.MIN_VALUE);
    const first = low.map((value) => Math.floor(value / edge));
    return { edge, first, counts: high.map((value, axis) => Math.floor(value / edge) - (first[axis] ?? 0) + 1) };
  }

  /**
   * Number of the cube a patch's center falls in together with the main way the
   * patch faces.
   *
   * @param patch Patch number.
   * @param grid Cubes.
   * @returns Whole number, the same for patches that join.
   */
  private cubeKey(patch: number, grid: SolidScriptMeshCubeGrid): number {
    const at = patch * 3;
    const facing = SolidScriptMeshPatchGraph.facingKey(
      this.areas[at] ?? 0,
      this.areas[at + 1] ?? 0,
      this.areas[at + 2] ?? 0,
    );
    let key = 0;
    for (let axis = 0; axis < 3; axis++) {
      const cube = Math.floor((this.centers[at + axis] ?? 0) / grid.edge) - (grid.first[axis] ?? 0);
      key = key * (grid.counts[axis] ?? 1) + cube;
    }
    return key * 6 + facing;
  }

  /**
   * Number of the axis direction a vector points along most: 0 and 1 for minus
   * and plus X, 2 and 3 for Y, 4 and 5 for Z.
   *
   * @param x X part.
   * @param y Y part.
   * @param z Z part.
   * @returns Direction number.
   */
  private static facingKey(x: number, y: number, z: number): number {
    const [ax, ay, az] = [Math.abs(x), Math.abs(y), Math.abs(z)];
    if (ax >= ay && ax >= az) return x < 0 ? 0 : 1;
    if (ay >= az) return y < 0 ? 2 : 3;
    return z < 0 ? 4 : 5;
  }

  /**
   * Adds a patch's area and area-weighted center to its group.
   *
   * @param patch Patch number.
   * @param group Group number.
   * @param centers Group center sums.
   * @param areas Group area sums.
   * @param weights Group area length sums.
   */
  private patchAddTo(
    patch: number,
    group: number,
    centers: Float64Array,
    areas: Float64Array,
    weights: Float64Array,
  ): void {
    const at = patch * 3;
    const ax = this.areas[at] ?? 0;
    const ay = this.areas[at + 1] ?? 0;
    const az = this.areas[at + 2] ?? 0;
    const weight = Math.sqrt(ax * ax + ay * ay + az * az);
    const to = group * 3;
    areas[to] = (areas[to] ?? 0) + ax;
    areas[to + 1] = (areas[to + 1] ?? 0) + ay;
    areas[to + 2] = (areas[to + 2] ?? 0) + az;
    for (let axis = 0; axis < 3; axis++)
      centers[to + axis] = (centers[to + axis] ?? 0) + (this.centers[at + axis] ?? 0) * weight;
    weights[group] = (weights[group] ?? 0) + weight;
  }

  /**
   * Groups next to each group.
   *
   * @param groups Group per patch.
   * @param count Number of groups.
   * @returns Group numbers per group.
   */
  private groupNeighbours(groups: Int32Array, count: number): number[][] {
    const neighbours = Array.from({ length: count }, (): number[] => []);
    const { starts, items } = this.neighbours;
    for (let patch = 0; patch < this.patchCount; patch++) {
      const group = groups[patch] ?? 0;
      const list = neighbours[group] as number[];
      for (let item = starts[patch] ?? 0; item < (starts[patch + 1] ?? 0); item++) {
        const other = groups[items[item] ?? 0] ?? 0;
        if (other !== group && !list.includes(other)) list.push(other);
      }
    }
    return neighbours;
  }

  /**
   * Packs lists of numbers one after another.
   *
   * @param lists Lists.
   * @returns Packed lists.
   */
  private static listsPacked(lists: readonly number[][]): SolidScriptMeshPackedLists {
    const starts = new Int32Array(lists.length + 1);
    lists.forEach((list, index) => (starts[index + 1] = (starts[index] ?? 0) + list.length));
    const items = new Int32Array(starts[lists.length] ?? 0);
    lists.forEach((list, index) => items.set(list, starts[index] ?? 0));
    return { starts, items };
  }

  /**
   * Faces using each point.
   *
   * @param mesh Mesh.
   * @returns Face numbers per point.
   */
  private static facesOfPoints(mesh: SolidScriptShapeMesh): SolidScriptMeshPackedLists {
    const starts = new Int32Array(mesh.points.length + 1);
    for (const face of mesh.faces) for (const point of face) starts[point + 1] = (starts[point + 1] ?? 0) + 1;
    for (let point = 0; point < mesh.points.length; point++)
      starts[point + 1] = (starts[point + 1] ?? 0) + (starts[point] ?? 0);
    const items = new Int32Array(starts[mesh.points.length] ?? 0);
    const filled = starts.slice(0, mesh.points.length);
    mesh.faces.forEach((face, faceIndex) => {
      for (const point of face) items[(filled[point] = (filled[point] ?? 0) + 1) - 1] = faceIndex;
    });
    return { starts, items };
  }

  /**
   * Faces sharing an edge with each face.
   *
   * @param mesh Mesh.
   * @param pointFaces Faces using each point.
   * @returns Face numbers per face.
   */
  private static facesAcrossEdges(
    mesh: SolidScriptShapeMesh,
    pointFaces: SolidScriptMeshPackedLists,
  ): SolidScriptMeshPackedLists {
    const starts = new Int32Array(mesh.faces.length + 1);
    mesh.faces.forEach((face, faceIndex) => {
      const found = SolidScriptMeshPatchGraph.faceNeighboursWrite(face, faceIndex, pointFaces, null, 0);
      starts[faceIndex + 1] = (starts[faceIndex] ?? 0) + found;
    });
    const items = new Int32Array(starts[mesh.faces.length] ?? 0);
    mesh.faces.forEach((face, faceIndex) =>
      SolidScriptMeshPatchGraph.faceNeighboursWrite(face, faceIndex, pointFaces, items, starts[faceIndex] ?? 0),
    );
    return { starts, items };
  }

  /**
   * Counts, and writes when given somewhere to write, every other face that
   * shares one of a face's edges, once per shared edge.
   *
   * @param face Face corners.
   * @param faceIndex Face number.
   * @param pointFaces Faces using each point.
   * @param items Where to write the faces, or null to only count them.
   * @param at Where in items to start writing.
   * @returns Number of faces found.
   */
  private static faceNeighboursWrite(
    face: readonly number[],
    faceIndex: number,
    pointFaces: SolidScriptMeshPackedLists,
    items: Int32Array | null,
    at: number,
  ): number {
    const { starts, items: faces } = pointFaces;
    let found = 0;
    for (let corner = 0; corner < face.length; corner++) {
      const point = face[corner] ?? 0;
      const next = face[(corner + 1) % face.length] ?? 0;
      for (let item = starts[point] ?? 0; item < (starts[point + 1] ?? 0); item++) {
        const other = faces[item] ?? 0;
        if (other === faceIndex || !SolidScriptMeshPatchGraph.listHas(pointFaces, next, other)) continue;
        if (items) items[at + found] = other;
        found++;
      }
    }
    return found;
  }

  /**
   * Whether one packed list holds a number.
   *
   * @param lists Packed lists.
   * @param list List number.
   * @param value Number to look for.
   * @returns True when the list holds it.
   */
  private static listHas(lists: SolidScriptMeshPackedLists, list: number, value: number): boolean {
    for (let item = lists.starts[list] ?? 0; item < (lists.starts[list + 1] ?? 0); item++)
      if (lists.items[item] === value) return true;
    return false;
  }
}
