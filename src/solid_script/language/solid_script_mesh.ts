import * as THREE from 'three';
import type { SolidScriptFaceTag, SolidScriptFaceTexture, SolidScriptShape } from './solid_script_shape.js';
import type { SolidScriptMode } from './solid_script_mode.js';
import { solidScriptMeshLimitCheck } from './solid_script_limits.js';
import { solidScriptMeshEdgeNumber, solidScriptMeshEdgeNumberEnds } from './solid_script_mesh_edge_table.js';

/** Texture coordinate of one face corner. */
export type SolidScriptUv = [number, number];

/**
 * A polygon mesh a script builds: shared corner points, faces as loops of point
 * numbers (counter-clockwise seen from outside), and optional texture
 * coordinates per face corner. Unlike solids it may be open, dented or
 * non-convex, and becomes a regular mesh object instead of brushes.
 */
export interface SolidScriptShapeMesh {
  kind: 'mesh';
  label: string;
  points: THREE.Vector3[];
  faces: number[][];
  /**
   * Corner coordinates per face, in the face's corner order, or null for
   * automatic ones.
   */
  uvs: (SolidScriptUv[] | null)[];
  /**
   * Library texture of the whole mesh, from a Texture block; none keeps the
   * default.
   */
  texture?: string;
  /** Tags the operations that built faces gave them, such as Inner. */
  faceTags?: SolidScriptFaceTag[];
  /** Textures of single faces, from Texture Faces; they win over texture. */
  faceTextures?: SolidScriptFaceTexture[];
  /**
   * How it combines with the meshes before it: Subtractive cuts itself out of
   * them and Intersecting keeps only the overlap; none adds it.
   */
  mode?: SolidScriptMode;
  /**
   * Accumulated pose of the mesh since its UVs were written. Transform UVs
   * World Aligned uses it to project from the current script-space position,
   * then drops it.
   */
  uvCarry?: THREE.Matrix4;
}

/** Most corner points a mesh may have after an operation. */
export { SOLID_SCRIPT_MESH_POINTS_MAX } from './solid_script_limits.js';

/** Told when a tool would turn a brush into a mesh. */
export const SOLID_SCRIPT_MESH_NEEDS_WRAP =
  'This would no longer be a convex solid. Wrap it in Mesh From Solids first.';

/**
 * Checks a mesh's size and its faces' point numbers.
 *
 * @param mesh Mesh.
 * @returns The mesh.
 */
export function solidScriptMeshChecked(mesh: SolidScriptShapeMesh): SolidScriptShapeMesh {
  solidScriptMeshLimitCheck(mesh.points.length, mesh.faces);
  if (mesh.faces.length === 0) throw new Error('a mesh needs at least one Face line');
  mesh.faces.forEach((face, index) => {
    if (face.length < 3) throw new Error(`face ${index} has ${face.length} corners; a face needs at least 3`);
    for (const corner of face)
      if (!Number.isInteger(corner) || corner < 0 || corner >= mesh.points.length)
        throw new Error(
          `face ${index} uses point ${corner}, but the mesh has points 0 to ${mesh.points.length - 1}; Vertex lines count from 0`,
        );
    if (solidScriptFaceRepeats(face)) throw new Error(`face ${index} uses the same point twice`);
  });
  return mesh;
}

/**
 * Whether a face uses the same point twice. Faces are short, so comparing every
 * pair is quicker than building a set.
 *
 * @param face Point numbers of the face.
 * @returns True when a point repeats.
 */
function solidScriptFaceRepeats(face: readonly number[]): boolean {
  for (let first = 0; first < face.length; first++)
    for (let second = first + 1; second < face.length; second++) if (face[first] === face[second]) return true;
  return false;
}

/**
 * Joins meshes into one, keeping every face and its tags. A mesh holds one
 * texture, so the result takes the first texture any of them has.
 *
 * @param meshes Meshes.
 * @param label Label of the result.
 * @returns Mesh.
 */
export function solidScriptMeshJoin(meshes: readonly SolidScriptShapeMesh[], label: string): SolidScriptShapeMesh {
  const joined: SolidScriptShapeMesh = { kind: 'mesh', label, points: [], faces: [], uvs: [] };
  for (const mesh of meshes) {
    const base = joined.points.length;
    joined.points.push(...mesh.points.map((point) => point.clone()));
    joined.faces.push(...mesh.faces.map((face) => face.map((corner) => corner + base)));
    joined.uvs.push(...mesh.uvs.map((uv) => (uv ? uv.map(([u, v]): SolidScriptUv => [u, v]) : null)));
    if (joined.texture === undefined && mesh.texture !== undefined) joined.texture = mesh.texture;
    if (mesh.faceTags) joined.faceTags = [...(joined.faceTags ?? []), ...mesh.faceTags];
    if (mesh.faceTextures) joined.faceTextures = [...(joined.faceTextures ?? []), ...mesh.faceTextures];
  }
  return joined;
}

/**
 * Moves a mesh by a matrix; a mirroring matrix flips the faces so they still
 * face outwards.
 *
 * @param mesh Mesh.
 * @param matrix Matrix.
 * @returns Moved mesh.
 */
export function solidScriptMeshTransform(mesh: SolidScriptShapeMesh, matrix: THREE.Matrix4): SolidScriptShapeMesh {
  const flip = matrix.determinant() < 0;
  const moved: SolidScriptShapeMesh = {
    ...mesh,
    points: mesh.points.map((point) => point.clone().applyMatrix4(matrix)),
    faces: flip ? mesh.faces.map((face) => [...face].reverse()) : mesh.faces.map((face) => [...face]),
    uvs: flip ? mesh.uvs.map((uv) => (uv ? [...uv].reverse() : null)) : mesh.uvs,
    ...(mesh.faceTags ? { faceTags: solidScriptFacePinsTransform(mesh.faceTags, matrix) } : {}),
    ...(mesh.faceTextures ? { faceTextures: solidScriptFacePinsTransform(mesh.faceTextures, matrix) } : {}),
  };
  const uvCarry = solidScriptMeshUvCarry(mesh, matrix);
  if (uvCarry) moved.uvCarry = uvCarry;
  else delete moved.uvCarry;
  return moved;
}

/**
 * Accumulated mesh pose after this transform, so World Aligned can project from
 * the current position. Vertex UVs travel with the points, so the whole matrix
 * is stored.
 *
 * @param mesh Mesh before the transform.
 * @param matrix Transform applied to its points.
 * @returns Pose, or none when it is still the identity.
 */
function solidScriptMeshUvCarry(mesh: SolidScriptShapeMesh, matrix: THREE.Matrix4): THREE.Matrix4 | undefined {
  const pose = mesh.uvCarry ? matrix.clone().multiply(mesh.uvCarry) : matrix.clone();
  return pose.equals(new THREE.Matrix4()) ? undefined : pose;
}

/**
 * Moves records pinned to faces by a point and a direction, such as face tags
 * and face textures, with their shape.
 *
 * @param tags Records in script space.
 * @param matrix Transform.
 * @returns Moved records.
 */
export function solidScriptFacePinsTransform<Pin extends { point: THREE.Vector3; normal: THREE.Vector3 }>(
  tags: readonly Pin[],
  matrix: THREE.Matrix4,
): Pin[] {
  const normals = new THREE.Matrix3().getNormalMatrix(matrix);
  return tags.map((face) => ({
    ...face,
    point: face.point.clone().applyMatrix4(matrix),
    normal: face.normal.clone().applyMatrix3(normals).normalize(),
  }));
}

/**
 * Newell normal of a loop of points.
 *
 * @param points Mesh points.
 * @param loop Point numbers.
 * @returns Unit normal, or zero for a degenerate loop.
 */
export function solidScriptMeshLoopNormal(points: readonly THREE.Vector3[], loop: readonly number[]): THREE.Vector3 {
  const normal = new THREE.Vector3();
  loop.forEach((index, corner) => {
    const a = points[index]!;
    const b = points[loop[(corner + 1) % loop.length]!]!;
    normal.x += (a.y - b.y) * (a.z + b.z);
    normal.y += (a.z - b.z) * (a.x + b.x);
    normal.z += (a.x - b.x) * (a.y + b.y);
  });
  return normal.lengthSq() > 0 ? normal.normalize() : normal;
}

/**
 * Average of a loop's points.
 *
 * @param points Mesh points.
 * @param loop Point numbers.
 * @returns Center.
 */
export function solidScriptMeshLoopCenter(points: readonly THREE.Vector3[], loop: readonly number[]): THREE.Vector3 {
  return loop.reduce((sum, index) => sum.add(points[index]!), new THREE.Vector3()).divideScalar(loop.length);
}

/**
 * Smooth normal of every point: the area-weighted average of its faces'
 * normals.
 *
 * @param mesh Mesh.
 * @returns Unit normals per point.
 */
export function solidScriptMeshPointNormals(mesh: SolidScriptShapeMesh): THREE.Vector3[] {
  const normals = mesh.points.map(() => new THREE.Vector3());
  for (const face of mesh.faces) {
    const area = solidScriptMeshLoopArea(mesh.points, face);
    for (const index of face) normals[index]!.add(area);
  }
  return normals.map((normal) => (normal.lengthSq() > 0 ? normal.normalize() : normal));
}

/**
 * Twice the area of a loop of points, pointing along its normal, from a fan of
 * triangles around its first point.
 *
 * @param points Mesh points.
 * @param loop Point numbers.
 * @returns Area vector, twice the area long.
 */
export function solidScriptMeshLoopArea(points: readonly THREE.Vector3[], loop: readonly number[]): THREE.Vector3 {
  const first = points[loop[0]!]!;
  const area = new THREE.Vector3();
  for (let corner = 1; corner + 1 < loop.length; corner++) {
    const b = points[loop[corner]!]!.clone().sub(first);
    const c = points[loop[corner + 1]!]!.clone().sub(first);
    area.add(b.cross(c));
  }
  return area;
}

/**
 * Reads which points each point joins by an edge, and the border points of open
 * meshes, which smoothing keeps still.
 *
 * @param mesh Mesh.
 * @returns Neighbours by point, and the fixed points.
 */
function solidScriptMeshSmoothLinks(mesh: SolidScriptShapeMesh): { neighbours: Set<number>[]; fixed: Set<number> } {
  const neighbours = mesh.points.map(() => new Set<number>());
  const count = mesh.points.length;
  const edgeUse = new Map<number, number>();
  for (const face of mesh.faces)
    face.forEach((a, corner) => {
      const b = face[(corner + 1) % face.length]!;
      neighbours[a]!.add(b);
      neighbours[b]!.add(a);
      const key = solidScriptMeshEdgeNumber(a, b, count);
      edgeUse.set(key, (edgeUse.get(key) ?? 0) + 1);
    });
  const fixed = new Set<number>();
  for (const [key, uses] of edgeUse)
    if (uses < 2) for (const index of solidScriptMeshEdgeNumberEnds(key, count)) fixed.add(index);
  return { neighbours, fixed };
}

/**
 * Relaxes the mesh: moves every point part of the way to the average of its
 * neighbours, a number of times. Border points of open meshes stay put.
 *
 * @param mesh Mesh.
 * @param iterations Rounds.
 * @param strength Share of the way to move each round, 0 to 1.
 * @returns Smoothed mesh.
 */
export function solidScriptMeshSmooth(
  mesh: SolidScriptShapeMesh,
  iterations: number,
  strength: number,
): SolidScriptShapeMesh {
  const { neighbours, fixed } = solidScriptMeshSmoothLinks(mesh);
  let points = mesh.points.map((point) => point.clone());
  for (let round = 0; round < iterations; round++)
    points = points.map((point, index) => {
      const around = neighbours[index]!;
      if (fixed.has(index) || around.size === 0) return point.clone();
      const average = [...around]
        .reduce((sum, other) => sum.add(points[other]!), new THREE.Vector3())
        .divideScalar(around.size);
      return point.clone().lerp(average, strength);
    });
  return { ...mesh, points };
}

/**
 * Returns whether a shape tree holds a mesh.
 *
 * @param shape Shape tree.
 * @returns True when any leaf is a mesh.
 */
export function solidScriptShapeHasMesh(shape: SolidScriptShape): boolean {
  const nested = shape.kind === 'boolean' || shape.kind === 'group' ? shape.children : undefined;
  return shape.kind === 'mesh' || (nested !== undefined && nested.some(solidScriptShapeHasMesh));
}

/**
 * Lists the meshes a script built: at the top or inside unions (cuts never hold
 * meshes).
 *
 * @param shapes Shapes.
 * @returns Meshes.
 */
export function solidScriptShapeMeshes(shapes: readonly SolidScriptShape[]): SolidScriptShapeMesh[] {
  return shapes.flatMap((shape) =>
    shape.kind === 'mesh'
      ? [shape]
      : shape.kind === 'boolean' || shape.kind === 'group'
        ? solidScriptShapeMeshes(shape.children)
        : [],
  );
}
