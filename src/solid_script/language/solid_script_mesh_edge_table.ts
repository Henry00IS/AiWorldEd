import type { SolidScriptShapeMesh } from './solid_script_mesh.js';

/**
 * Key of an undirected edge, one number for both directions.
 *
 * @param a Point number.
 * @param b Point number.
 * @param count Number of points in the mesh.
 * @returns Key.
 */
export function solidScriptMeshEdgeNumber(a: number, b: number, count: number): number {
  return a < b ? a * count + b : b * count + a;
}

/**
 * Point numbers of an undirected edge key, lower first.
 *
 * @param key Edge key.
 * @param count Number of points in the mesh the key was made for.
 * @returns Both point numbers.
 */
export function solidScriptMeshEdgeNumberEnds(key: number, count: number): [number, number] {
  return [Math.floor(key / count), key % count];
}

/**
 * Every edge of a mesh, numbered in the order its faces first meet them, with
 * the faces around each edge and the edge each face corner starts.
 */
export class SolidScriptMeshEdgeTable {
  /** Lower point number of every edge. */
  readonly lower: Int32Array;
  /** Higher point number of every edge. */
  readonly higher: Int32Array;
  /** First face around every edge. */
  readonly firstFace: Int32Array;
  /** Second face around every edge, or -1. */
  readonly secondFace: Int32Array;
  /** Number of faces around every edge. */
  readonly faceCount: Uint16Array;
  /** Edge from each face corner to the next, face after face. */
  readonly cornerEdge: Int32Array;
  /**
   * Index into cornerEdge of each face's first corner, with one more at the
   * end.
   */
  readonly faceStart: Int32Array;
  /** Number of different edges. */
  edgeCount = 0;

  /**
   * Numbers the edges of a mesh.
   *
   * @param mesh Mesh whose faces are read.
   */
  constructor(mesh: SolidScriptShapeMesh) {
    const corners = mesh.faces.reduce((sum, face) => sum + face.length, 0);
    this.lower = new Int32Array(corners);
    this.higher = new Int32Array(corners);
    this.firstFace = new Int32Array(corners);
    this.secondFace = new Int32Array(corners).fill(-1);
    this.faceCount = new Uint16Array(corners);
    this.cornerEdge = new Int32Array(corners);
    this.faceStart = new Int32Array(mesh.faces.length + 1);
    this.numberFaces(mesh);
  }

  /**
   * Walks every face corner, giving new edges the next number and noting the
   * face around each edge.
   *
   * @param mesh Mesh whose faces are read.
   */
  private numberFaces(mesh: SolidScriptShapeMesh): void {
    const known = new Map<number, number>();
    const count = mesh.points.length;
    let corner = 0;
    mesh.faces.forEach((face, faceIndex) => {
      this.faceStart[faceIndex] = corner;
      for (let slot = 0; slot < face.length; slot++) {
        const edge = this.edgeOf(known, face[slot]!, face[(slot + 1) % face.length]!, count);
        this.cornerEdge[corner++] = edge;
        this.faceAdd(edge, faceIndex);
      }
    });
    this.faceStart[mesh.faces.length] = corner;
  }

  /**
   * Finds the number of an edge, giving it the next one when it is new.
   *
   * @param known Edge numbers by key.
   * @param a Point number.
   * @param b Point number.
   * @param count Number of points in the mesh.
   * @returns Edge number.
   */
  private edgeOf(known: Map<number, number>, a: number, b: number, count: number): number {
    const key = solidScriptMeshEdgeNumber(a, b, count);
    const found = known.get(key);
    if (found !== undefined) return found;
    const edge = this.edgeCount++;
    this.lower[edge] = Math.min(a, b);
    this.higher[edge] = Math.max(a, b);
    known.set(key, edge);
    return edge;
  }

  /**
   * Notes one more face around an edge.
   *
   * @param edge Edge number.
   * @param faceIndex Face number.
   */
  private faceAdd(edge: number, faceIndex: number): void {
    const seen = this.faceCount[edge]!;
    if (seen === 0) this.firstFace[edge] = faceIndex;
    else if (seen === 1) this.secondFace[edge] = faceIndex;
    this.faceCount[edge] = seen + 1;
  }
}
