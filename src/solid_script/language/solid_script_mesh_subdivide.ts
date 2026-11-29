import * as THREE from 'three';
import {
  solidScriptMeshChecked,
  solidScriptMeshLoopCenter,
  type SolidScriptShapeMesh,
  type SolidScriptUv,
} from './solid_script_mesh.js';
import { SolidScriptMeshEdgeTable } from './solid_script_mesh_edge_table.js';
import { solidScriptMeshEdgeKey as solidScriptMeshEdgePair } from './solid_script_mesh_edge_split.js';

/** Creases and corner rules that decide where Subdivide moves points. */
interface SolidScriptSubdivideCreases {
  /** Creased edges, by solidScriptMeshEdgePair key. */
  sharp: ReadonlySet<string>;
  /** True to keep the corners of an open mesh's border where they are. */
  keepCorners: boolean;
}

/** What is known about the edges, faces and neighbours around every point. */
interface SolidScriptSubdividePointSums {
  /** Number of edges at each point. */
  edges: Uint16Array;
  /** Number of creased or border edges at each point. */
  hardEdges: Uint16Array;
  /** Number of face corners at each point. */
  faces: Uint16Array;
  /** Summed positions of all neighbours, three numbers per point. */
  neighbours: Float64Array;
  /** Summed positions of neighbours over creased or border edges. */
  hardNeighbours: Float64Array;
  /** Summed centers of the faces around each point. */
  faceCenters: Float64Array;
}

/**
 * Subdivides every face once: a point in the middle of each face and each edge,
 * and one quad per face corner. Smooth moves the points like Catmull-Clark
 * subdivision, rounding the mesh; without it the shape stays exactly as it was,
 * only with more faces.
 *
 * Sharp edges stay creased: they split at their middle, and a point where two
 * of them meet slides only along them; where more meet it stays put. Keep
 * Corners holds the corners of an open mesh's border in place.
 *
 * @param mesh Mesh.
 * @param smooth True to round the mesh.
 * @param sharp Creased edges, by solidScriptMeshEdgePair key.
 * @param keepCorners True to keep border corners where they are.
 * @returns Subdivided mesh.
 */
export function solidScriptMeshSubdivide(
  mesh: SolidScriptShapeMesh,
  smooth: boolean,
  sharp: ReadonlySet<string> = new Set(),
  keepCorners = false,
): SolidScriptShapeMesh {
  const table = new SolidScriptMeshEdgeTable(mesh);
  const facePoints = mesh.faces.map((face) => solidScriptMeshLoopCenter(mesh.points, face));
  const edgePoints = solidScriptSubdivideEdgePoints(mesh, table, facePoints, smooth ? sharp : null);
  const moved = smooth
    ? solidScriptSubdivideCornerPoints(mesh, table, facePoints, { sharp, keepCorners })
    : mesh.points.map((point) => point.clone());
  const cells = solidScriptSubdivideCells(mesh, table, moved.length, moved.length + edgePoints.length);
  const points = moved.concat(edgePoints, facePoints);
  return solidScriptMeshChecked({ ...mesh, points, ...cells });
}

/**
 * The creased edges after one Subdivide: each sharp edge becomes the two halves
 * either side of its new middle point.
 *
 * @param mesh Mesh before Subdivide.
 * @param sharp Creased edges before.
 * @returns Creased edges after.
 */
export function solidScriptMeshSubdivideSharp(mesh: SolidScriptShapeMesh, sharp: ReadonlySet<string>): Set<string> {
  const next = new Set<string>();
  if (sharp.size === 0) return next;
  const table = new SolidScriptMeshEdgeTable(mesh);
  const count = mesh.points.length;
  for (let edge = 0; edge < table.edgeCount; edge++) {
    const [a, b] = [table.lower[edge]!, table.higher[edge]!];
    if (!sharp.has(solidScriptMeshEdgePair(a, b))) continue;
    next.add(solidScriptMeshEdgePair(a, count + edge));
    next.add(solidScriptMeshEdgePair(count + edge, b));
  }
  return next;
}

/**
 * The new point of every edge: its middle, or when rounding, the Catmull-Clark
 * blend of the middle and the centers of the two faces at an uncreased edge.
 *
 * @param mesh Mesh.
 * @param table Edges of the mesh.
 * @param facePoints Face centers.
 * @param rounding Creases when the mesh is rounded, or null to keep edge
 *   middles.
 * @returns Edge points in edge order.
 */
function solidScriptSubdivideEdgePoints(
  mesh: SolidScriptShapeMesh,
  table: SolidScriptMeshEdgeTable,
  facePoints: readonly THREE.Vector3[],
  rounding: ReadonlySet<string> | null,
): THREE.Vector3[] {
  const edgePoints: THREE.Vector3[] = [];
  for (let edge = 0; edge < table.edgeCount; edge++) {
    const [a, b] = [table.lower[edge]!, table.higher[edge]!];
    const middle = mesh.points[a]!.clone().add(mesh.points[b]!).multiplyScalar(0.5);
    const blends = rounding !== null && table.faceCount[edge] === 2 && !rounding.has(solidScriptMeshEdgePair(a, b));
    if (blends)
      middle
        .multiplyScalar(2)
        .add(facePoints[table.firstFace[edge]!]!)
        .add(facePoints[table.secondFace[edge]!]!)
        .multiplyScalar(0.25);
    edgePoints.push(middle);
  }
  return edgePoints;
}

/**
 * The four-sided faces of one subdivision: one per face corner, from the corner
 * through the next edge point and the face point to the previous edge point,
 * with texture coordinates built the same way.
 *
 * @param mesh Mesh.
 * @param table Edges of the mesh.
 * @param edgeBase Number of the first edge point.
 * @param faceBase Number of the first face point.
 * @returns New faces and their texture coordinates.
 */
function solidScriptSubdivideCells(
  mesh: SolidScriptShapeMesh,
  table: SolidScriptMeshEdgeTable,
  edgeBase: number,
  faceBase: number,
): { faces: number[][]; uvs: (SolidScriptUv[] | null)[] } {
  const faces: number[][] = [];
  const uvs: (SolidScriptUv[] | null)[] = [];
  mesh.faces.forEach((face, faceIndex) => {
    const start = table.faceStart[faceIndex]!;
    const uv = mesh.uvs[faceIndex] ?? null;
    const center = uv ? solidScriptUvAverage(uv) : null;
    for (let corner = 0; corner < face.length; corner++) {
      const before = (corner + face.length - 1) % face.length;
      const next = edgeBase + table.cornerEdge[start + corner]!;
      const previous = edgeBase + table.cornerEdge[start + before]!;
      faces.push([face[corner]!, next, faceBase + faceIndex, previous]);
      uvs.push(uv && center ? solidScriptSubdivideCellUv(uv, corner, center) : null);
    }
  });
  return { faces, uvs };
}

/**
 * Texture coordinates of the cell at one face corner.
 *
 * @param uv Coordinates of the face's corners.
 * @param corner Corner number.
 * @param center Average of the face's coordinates.
 * @returns Coordinates for the cell's four corners.
 */
function solidScriptSubdivideCellUv(
  uv: readonly SolidScriptUv[],
  corner: number,
  center: SolidScriptUv,
): SolidScriptUv[] {
  const here = uv[corner]!;
  const after = uv[(corner + 1) % uv.length]!;
  const before = uv[(corner + uv.length - 1) % uv.length]!;
  return [here, solidScriptUvMiddle(here, after), center, solidScriptUvMiddle(before, here)];
}

/**
 * Middle of two texture coordinates.
 *
 * @param first First coordinate.
 * @param second Second coordinate.
 * @returns Middle.
 */
function solidScriptUvMiddle(first: SolidScriptUv, second: SolidScriptUv): SolidScriptUv {
  return [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2];
}

/**
 * Average of texture coordinates.
 *
 * @param uvs Coordinates.
 * @returns Average.
 */
function solidScriptUvAverage(uvs: readonly SolidScriptUv[]): SolidScriptUv {
  let u = 0;
  let v = 0;
  for (const uv of uvs) {
    u += uv[0];
    v += uv[1];
  }
  return [u / uvs.length, v / uvs.length];
}

/**
 * Catmull-Clark positions of the original points. Border points follow their
 * border edges only, so open meshes keep their outline.
 *
 * @param mesh Mesh.
 * @param table Edges of the mesh.
 * @param facePoints Face centers.
 * @param creases Sharp edges, and whether border corners stay put.
 * @returns Moved points.
 */
function solidScriptSubdivideCornerPoints(
  mesh: SolidScriptShapeMesh,
  table: SolidScriptMeshEdgeTable,
  facePoints: readonly THREE.Vector3[],
  creases: SolidScriptSubdivideCreases,
): THREE.Vector3[] {
  const sums = solidScriptSubdividePointSums(mesh, table, facePoints, creases.sharp);
  return mesh.points.map((point, index) => solidScriptSubdivideCornerPoint(point, index, sums, creases));
}

/**
 * Adds up what surrounds every point: edges, neighbours and face centers.
 *
 * @param mesh Mesh.
 * @param table Edges of the mesh.
 * @param facePoints Face centers.
 * @param sharp Creased edges.
 * @returns Sums per point.
 */
function solidScriptSubdividePointSums(
  mesh: SolidScriptShapeMesh,
  table: SolidScriptMeshEdgeTable,
  facePoints: readonly THREE.Vector3[],
  sharp: ReadonlySet<string>,
): SolidScriptSubdividePointSums {
  const size = mesh.points.length;
  const sums: SolidScriptSubdividePointSums = {
    edges: new Uint16Array(size),
    hardEdges: new Uint16Array(size),
    faces: new Uint16Array(size),
    neighbours: new Float64Array(size * 3),
    hardNeighbours: new Float64Array(size * 3),
    faceCenters: new Float64Array(size * 3),
  };
  for (let edge = 0; edge < table.edgeCount; edge++) {
    const [a, b] = [table.lower[edge]!, table.higher[edge]!];
    const hard = table.faceCount[edge]! < 2 || (sharp.size > 0 && sharp.has(solidScriptMeshEdgePair(a, b)));
    solidScriptSubdivideNeighbourAdd(sums, mesh.points, a, b, hard);
    solidScriptSubdivideNeighbourAdd(sums, mesh.points, b, a, hard);
  }
  mesh.faces.forEach((face, faceIndex) => {
    for (const point of face) solidScriptSubdivideVectorAdd(sums.faceCenters, point, facePoints[faceIndex]!);
    for (const point of face) sums.faces[point] = sums.faces[point]! + 1;
  });
  return sums;
}

/**
 * Notes one neighbour of a point.
 *
 * @param sums Sums being built.
 * @param points Mesh points.
 * @param point Point that gains a neighbour.
 * @param neighbour Its neighbour.
 * @param hard True when the edge between them is creased or on the border.
 */
function solidScriptSubdivideNeighbourAdd(
  sums: SolidScriptSubdividePointSums,
  points: readonly THREE.Vector3[],
  point: number,
  neighbour: number,
  hard: boolean,
): void {
  sums.edges[point] = sums.edges[point]! + 1;
  solidScriptSubdivideVectorAdd(sums.neighbours, point, points[neighbour]!);
  if (!hard) return;
  sums.hardEdges[point] = sums.hardEdges[point]! + 1;
  solidScriptSubdivideVectorAdd(sums.hardNeighbours, point, points[neighbour]!);
}

/**
 * Adds a vector to one slot of a packed sum.
 *
 * @param packed Three numbers per slot.
 * @param slot Slot number.
 * @param vector Vector to add.
 */
function solidScriptSubdivideVectorAdd(packed: Float64Array, slot: number, vector: THREE.Vector3): void {
  packed[slot * 3] = packed[slot * 3]! + vector.x;
  packed[slot * 3 + 1] = packed[slot * 3 + 1]! + vector.y;
  packed[slot * 3 + 2] = packed[slot * 3 + 2]! + vector.z;
}

/**
 * Reads one slot of a packed sum into a vector.
 *
 * @param packed Three numbers per slot.
 * @param slot Slot number.
 * @returns New vector.
 */
function solidScriptSubdivideVectorRead(packed: Float64Array, slot: number): THREE.Vector3 {
  return new THREE.Vector3(packed[slot * 3], packed[slot * 3 + 1], packed[slot * 3 + 2]);
}

/**
 * Where one original point moves to.
 *
 * @param point Position of the point.
 * @param index Point number.
 * @param sums Sums around every point.
 * @param creases Sharp edges, and whether border corners stay put.
 * @returns New position.
 */
function solidScriptSubdivideCornerPoint(
  point: THREE.Vector3,
  index: number,
  sums: SolidScriptSubdividePointSums,
  creases: SolidScriptSubdivideCreases,
): THREE.Vector3 {
  const border = sums.hardEdges[index]!;
  const corner = creases.keepCorners && border >= 2 && sums.faces[index] === 1;
  if (corner || (border > 2 && creases.sharp.size > 0)) return point.clone();
  if (border >= 2)
    return point
      .clone()
      .multiplyScalar(6)
      .add(solidScriptSubdivideVectorRead(sums.hardNeighbours, index))
      .divideScalar(6 + border);
  if (sums.faces[index] === 0 || sums.edges[index] === 0) return point.clone();
  return solidScriptSubdivideInteriorPoint(point, index, sums);
}

/**
 * Catmull-Clark position of a point with no border or crease: the average of
 * the face centers around it, twice the average of its edge middles and the
 * point itself weighed by the number of edges less three, over the number of
 * edges.
 *
 * @param point Position of the point.
 * @param index Point number.
 * @param sums Sums around every point.
 * @returns New position.
 */
function solidScriptSubdivideInteriorPoint(
  point: THREE.Vector3,
  index: number,
  sums: SolidScriptSubdividePointSums,
): THREE.Vector3 {
  const valence = sums.edges[index]!;
  const faceAverage = solidScriptSubdivideVectorRead(sums.faceCenters, index).divideScalar(sums.faces[index]!);
  const neighbourAverage = solidScriptSubdivideVectorRead(sums.neighbours, index).divideScalar(valence);
  const edgeAverage = point.clone().add(neighbourAverage).multiplyScalar(0.5);
  return faceAverage
    .add(edgeAverage.multiplyScalar(2))
    .add(point.clone().multiplyScalar(valence - 3))
    .divideScalar(valence);
}
