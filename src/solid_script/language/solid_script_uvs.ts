import * as THREE from 'three';
import { SurfaceUvMatrix } from '@/texture/uv_matrix/surface_uv_matrix.js';
import { solidScriptUvPolicyOf, solidScriptUvPolicyMap } from './solid_script_uv_policy.js';
import { fitSurfaceUvMatrixFromWorldSamples } from '@/texture/uv_matrix/surface_uv_matrix_fit.js';
import { createDefaultFaceSurface, orientDefaultFaceSurface } from '@/texture/uv_matrix/face_surface_description.js';
import { textureUvProjectAxis, textureUvProjectPoint } from '@/texture/uv_project/texture_uv_project_view.js';
import {
  solidScriptGeometryFaces,
  type SolidScriptFaceFacts,
  type SolidScriptGeometryLeaf,
} from './solid_script_geometry.js';
import { solidScriptValueNumbers, type SolidScriptValue } from './solid_script_value.js';
import { solidScriptVectorReadWritten } from './solid_script_vector.js';
import type { SolidScriptShapeMesh } from './solid_script_mesh.js';
import {
  solidScriptShapeMapLeaves,
  type SolidScriptFaceUv,
  type SolidScriptShape,
  type SolidScriptShapeSolid,
} from './solid_script_shape.js';
import type { SolidScriptUseFaceTexture } from './solid_script_system.js';
import { DEFAULT_CHECKER_TEXTURE_ID } from '@/texture/library/texture_id.js';
import { modifierStackPrimitivePlanarUv } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_primitive_planar.js';

/** Closest a stored UV record may be to a face plane to count as that face. */
const SOLID_SCRIPT_FACE_UV_ALIGN = 0.99;
const SOLID_SCRIPT_FACE_UV_GAP = 1e-4;

/**
 * Turns received face records that carry a UV matrix into script-space UV
 * records Input Objects can store on a solid.
 *
 * @param faces Received face textures, when any.
 * @returns Records, or none when no face has a matrix.
 */
export function solidScriptUseFaceUvs(
  faces: readonly SolidScriptUseFaceTexture[] | undefined,
): SolidScriptFaceUv[] | undefined {
  const mapped = (faces ?? []).flatMap((face) =>
    face.uv
      ? [{ point: new THREE.Vector3(...face.point), normal: new THREE.Vector3(...face.normal), uv: face.uv }]
      : [],
  );
  return mapped.length > 0 ? mapped : undefined;
}

/**
 * Builds a stored UV record for one face, in script space.
 *
 * @param face Face facts.
 * @param uv UV matrix in script space.
 * @returns Record.
 */
export function solidScriptFaceUvRecord(face: SolidScriptFaceFacts, uv: SurfaceUvMatrix): SolidScriptFaceUv {
  return { point: face.center.clone(), normal: face.normal.clone(), uv };
}

/**
 * Replaces the UV records of the given faces on a solid, leaving other faces as
 * they were.
 *
 * @param leaf Solid.
 * @param added Records to store.
 * @returns Solid with those records.
 */
export function solidScriptSolidFaceUvsWrite(
  leaf: SolidScriptShapeSolid,
  added: readonly SolidScriptFaceUv[],
): SolidScriptShapeSolid {
  const kept = (leaf.faceUvs ?? []).filter((old) => !added.some((next) => solidScriptFaceUvSame(old, next)));
  const { boxUvSize: _boxUvSize, ...rest } = leaf;
  void _boxUvSize;
  return { ...rest, faceUvs: [...kept, ...added] };
}

/**
 * Tells whether two records describe the same face plane.
 *
 * @param left First record.
 * @param right Second record.
 * @returns True when they share a plane.
 */
function solidScriptFaceUvSame(left: SolidScriptFaceUv, right: SolidScriptFaceUv): boolean {
  return (
    left.normal.dot(right.normal) >= SOLID_SCRIPT_FACE_UV_ALIGN &&
    Math.abs(left.normal.dot(left.point.clone().sub(right.point))) <= SOLID_SCRIPT_FACE_UV_GAP
  );
}

/** Most rounds the turn of a matrix is refined for. */
const SOLID_SCRIPT_UV_TURN_ROUNDS = 32;

/** Closest the turn of a matrix may be to no turn, or to its last round. */
const SOLID_SCRIPT_UV_TURN_EPSILON = 1e-9;

/**
 * Finds the turn in a matrix: what is left once its stretch is taken out, a
 * rotation that may also mirror. Nested blocks such as a Rotate inside a Scale
 * that is not even still have one.
 *
 * @param matrix Transform.
 * @returns Turn, or null when the matrix only moves, scales or flattens.
 */
export function solidScriptMatrixTurn(matrix: THREE.Matrix4): THREE.Matrix3 | null {
  let turn = new THREE.Matrix3().setFromMatrix4(matrix);
  if (Math.abs(turn.determinant()) < SOLID_SCRIPT_UV_TURN_EPSILON) return null;
  for (let round = 0; round < SOLID_SCRIPT_UV_TURN_ROUNDS; round++) {
    const flipped = turn.clone().invert().transpose();
    const next = new THREE.Matrix3().fromArray(
      turn.elements.map((value, index) => (value + flipped.elements[index]!) / 2),
    );
    const settled = next.elements.every(
      (value, index) => Math.abs(value - turn.elements[index]!) < SOLID_SCRIPT_UV_TURN_EPSILON,
    );
    turn = next;
    if (settled) break;
  }
  const still = turn.elements.every(
    (value, index) => Math.abs(value - (index % 4 === 0 ? 1 : 0)) < SOLID_SCRIPT_UV_TURN_EPSILON,
  );
  return still ? null : turn;
}

/**
 * The default mapping of a face of a solid: the planar mapping of the built-in
 * generators, one repeat per metre, measured from an anchor so neighbouring
 * solids continue one texture.
 *
 * @param normal Unit face normal in script space.
 * @param anchor Point the texture is measured from, in script space.
 * @returns UV matrix in script space.
 */
export function solidScriptFaceUvDefault(normal: THREE.Vector3, anchor: THREE.Vector3): SurfaceUvMatrix {
  return modifierStackPrimitivePlanarUv(normal, anchor);
}

/**
 * Gives a newly built solid the point its unmapped faces measure their texture
 * from: the box's lowest corner, when the run has a usable one.
 *
 * @param solid Solid just built, before the enclosing transform.
 * @param corner Value of Box.Min.
 * @returns The same solid.
 */
export function solidScriptSolidUvAnchored(
  solid: SolidScriptShapeSolid,
  corner: SolidScriptValue,
): SolidScriptShapeSolid {
  const numbers = solidScriptValueNumbers(corner);
  if (numbers?.length === 3 && numbers.every(Number.isFinite)) solid.uvAnchor = new THREE.Vector3(...numbers);
  return solid;
}

/**
 * Gives every solid of a shape tree that has no texture anchor yet the box's
 * lowest corner as one, leaving the others as they are.
 *
 * @param shape Shape tree, before the enclosing transform.
 * @param corner Value of Box.Min.
 * @returns Tree whose solids all have an anchor when the corner is usable.
 */
export function solidScriptShapeUvAnchored(shape: SolidScriptShape, corner: SolidScriptValue): SolidScriptShape {
  return solidScriptShapeMapLeaves(shape, (leaf) =>
    leaf.kind === 'solid' && !leaf.uvAnchor ? solidScriptSolidUvAnchored({ ...leaf }, corner) : leaf,
  );
}

/**
 * Where a solid's texture anchor goes through a transform: along with the solid
 * when its textures move with it, and nowhere when they are World Aligned.
 *
 * @param leaf Solid before the transform.
 * @param anchor Its anchor.
 * @param matrix Transform applied to its points.
 * @returns Anchor after the transform.
 */
export function solidScriptUvAnchorCarry(
  leaf: SolidScriptShapeSolid,
  anchor: THREE.Vector3,
  matrix: THREE.Matrix4,
): THREE.Vector3 {
  if (solidScriptUvPolicyOf(leaf).textures === 'world') return anchor.clone();
  return anchor.clone().applyMatrix4(solidScriptUvCarryMatrix(leaf, matrix));
}

/**
 * Rigid pose a transform applies to a solid's texture mappings when they move
 * with the solid: the centre is taken to its new place, and any turn is about
 * that centre. A received brush stores no turn, only the centre move.
 *
 * @param leaf Solid before the transform.
 * @param matrix Transform applied to its points.
 * @returns Pose.
 */
export function solidScriptUvCarryMatrix(leaf: SolidScriptShapeSolid, matrix: THREE.Matrix4): THREE.Matrix4 {
  const turn = leaf.received ? null : solidScriptMatrixTurn(matrix);
  const rotation = turn ?? new THREE.Matrix3();
  const center = solidScriptLeafCenter(leaf);
  const carry = new THREE.Matrix4().setFromMatrix3(rotation);
  carry.setPosition(center.clone().applyMatrix4(matrix).sub(center.clone().applyMatrix3(rotation)));
  return carry;
}

/**
 * Accumulated pose of mappings that moved with the solid, after this transform.
 * World Aligned mappings stay where they are, so the stored pose is unchanged.
 *
 * @param leaf Solid before the transform.
 * @param matrix Transform applied to its points.
 * @returns Pose to store, or none when it is still the identity.
 */
export function solidScriptUvCarryAccumulate(
  leaf: SolidScriptShapeSolid,
  matrix: THREE.Matrix4,
): THREE.Matrix4 | undefined {
  if (solidScriptUvPolicyOf(leaf).textures === 'world') return leaf.uvCarry;
  const carry = solidScriptUvCarryMatrix(leaf, matrix);
  const pose = leaf.uvCarry ? carry.clone().multiply(leaf.uvCarry) : carry;
  return pose.equals(new THREE.Matrix4()) ? undefined : pose;
}

/**
 * Carries the texture of a solid through a transform, the way a brush turned or
 * moved in the editor keeps its own UVs: a move or turn takes the texture
 * along, while a scale changes the size of the shape, not of the texture. When
 * the transform turns the solid, every face keeps the mapping it had, mapped,
 * box projected or default, so it no longer follows the new way the face
 * looks.
 *
 * @param leaf Solid before the transform.
 * @param matrix Transform applied to its points.
 * @returns Records in the new space, or undefined when the faces keep their
 *   default or box mapping.
 */
export function solidScriptFaceUvsCarry(
  leaf: SolidScriptShapeSolid,
  matrix: THREE.Matrix4,
): SolidScriptFaceUv[] | undefined {
  const turn = leaf.received ? null : solidScriptMatrixTurn(matrix);
  if (!turn && !leaf.faceUvs) return undefined;
  const records = turn ? solidScriptFaceUvsOwn(leaf) : (leaf.faceUvs ?? []);
  const policy = solidScriptUvPolicyOf(leaf);
  const world = policy.textures === 'world';
  const reflected = matrix.determinant() < 0 && policy.readable === true;
  const carry: SolidScriptFaceUvCarry = {
    matrix,
    normals: new THREE.Matrix3().getNormalMatrix(matrix),
    back: world ? null : solidScriptUvCarryMatrix(leaf, matrix).invert(),
    reflected,
    originals: reflected || world ? solidScriptGeometryFaces([leaf]) : [],
  };
  return records.map((face) => solidScriptFaceUvCarried(face, carry));
}

/**
 * Records the mapping each face of a solid has now, at its center.
 *
 * @param leaf Solid.
 * @returns Records.
 */
function solidScriptFaceUvsOwn(leaf: SolidScriptShapeSolid): SolidScriptFaceUv[] {
  const center = solidScriptLeafCenter(leaf);
  return solidScriptGeometryFaces([leaf]).map((face) => ({
    point: face.center,
    normal: face.normal,
    uv: solidScriptFaceUvOwn(leaf, face.center, face.normal, center),
  }));
}

/** How the face records of one solid are carried through a transform. */
interface SolidScriptFaceUvCarry {
  matrix: THREE.Matrix4;
  normals: THREE.Matrix3;
  back: THREE.Matrix4 | null;
  reflected: boolean;
  originals: readonly SolidScriptFaceFacts[];
}

/**
 * Carries one face record through a transform, mapped by the policy of its
 * solid onto the corners of the face it came from.
 *
 * @param face Record before the transform.
 * @param carry How records are carried.
 * @returns Record in the new space.
 */
function solidScriptFaceUvCarried(face: SolidScriptFaceUv, carry: SolidScriptFaceUvCarry): SolidScriptFaceUv {
  const point = face.point.clone().applyMatrix4(carry.matrix);
  const normal = face.normal.clone().applyMatrix3(carry.normals).normalize();
  const source = carry.originals.find(
    (entry) =>
      entry.normal.dot(face.normal) >= SOLID_SCRIPT_FACE_UV_ALIGN &&
      Math.abs(entry.normal.dot(entry.center.clone().sub(face.point))) <= SOLID_SCRIPT_FACE_UV_GAP,
  );
  const uv = solidScriptUvPolicyMap(face.uv, source?.corners ?? [], carry.back, carry.reflected, 0, 0);
  return { point, normal, uv };
}

/**
 * Rewrites a solid's face mappings so they stay where they are in the world,
 * from the solid's current script-space position, then forgets the copied
 * pose.
 *
 * @param leaf Solid whose textures just became World Aligned.
 * @returns Solid with world-locked mappings.
 */
export function solidScriptFaceUvsWorldLock(leaf: SolidScriptShapeSolid): SolidScriptShapeSolid {
  const pose = leaf.uvCarry;
  if (pose && !pose.equals(new THREE.Matrix4())) {
    const written = solidScriptFaceUvsWorldLockApply(leaf, pose);
    if (written.faceUvs) leaf.faceUvs = written.faceUvs;
    if (leaf.uvAnchor) leaf.uvAnchor = leaf.uvAnchor.clone().applyMatrix4(pose.clone().invert());
    delete leaf.boxUvSize;
  }
  delete leaf.uvCarry;
  return leaf;
}

/**
 * Fits world-locked mappings to the solid's current faces.
 *
 * @param leaf Solid.
 * @param pose Accumulated copied pose to apply to each mapping.
 * @returns Solid with those records.
 */
function solidScriptFaceUvsWorldLockApply(leaf: SolidScriptShapeSolid, pose: THREE.Matrix4): SolidScriptShapeSolid {
  const center = solidScriptLeafCenter(leaf);
  return solidScriptSolidFaceUvsWrite(
    leaf,
    solidScriptGeometryFaces([leaf]).map((face) =>
      solidScriptFaceUvRecord(
        face,
        solidScriptUvPolicyMap(
          solidScriptFaceUvOwn(leaf, face.center, face.normal, center),
          face.corners,
          pose,
          false,
          0,
          0,
        ),
      ),
    ),
  );
}

/**
 * Rewrites a mesh's corner UVs so they stay where they are in the world, from
 * the mesh's current script-space position, then forgets the copied pose.
 *
 * @param mesh Mesh whose textures just became World Aligned.
 * @returns Mesh with world-locked corner UVs.
 */
export function solidScriptMeshUvsWorldLock(mesh: SolidScriptShapeMesh): SolidScriptShapeMesh {
  const pose = mesh.uvCarry;
  if (pose && !pose.equals(new THREE.Matrix4())) {
    let next = mesh;
    for (const face of solidScriptGeometryFaces([mesh]))
      next = solidScriptMeshFaceUvsWrite(
        next,
        face.index,
        face.corners.map((corner) =>
          textureUvProjectPoint(solidScriptFaceUvMatrix(face).multiplyMatrix4(pose), corner),
        ),
      );
    mesh.uvs = next.uvs;
  }
  delete mesh.uvCarry;
  return mesh;
}

/**
 * The mapping a face of a solid has now: its stored one, a box projection from
 * the solid's center, or the default mapping.
 *
 * @param leaf Solid.
 * @param point A point on the face, in script space.
 * @param normal Unit face normal in script space.
 * @param center Bounds center of the solid.
 * @returns UV matrix in script space.
 */
function solidScriptFaceUvOwn(
  leaf: SolidScriptShapeSolid,
  point: THREE.Vector3,
  normal: THREE.Vector3,
  center: THREE.Vector3,
): SurfaceUvMatrix {
  const stored = solidScriptFaceUvLookup(leaf, point, normal);
  if (stored) return stored;
  if (leaf.boxUvSize !== undefined && leaf.boxUvSize > 0) return textureUvProjectAxis(normal, leaf.boxUvSize, center);
  return solidScriptFaceUvDefault(normal, leaf.uvAnchor ?? center);
}

/**
 * Finds the stored UV matrix of a face, or a box projection, or the default
 * mapping aimed at the face.
 *
 * @param face Face facts.
 * @returns UV matrix in script space.
 */
export function solidScriptFaceUvMatrix(face: SolidScriptFaceFacts): SurfaceUvMatrix {
  const leaf = face.leaf;
  if (leaf.kind === 'solid') {
    const stored = solidScriptFaceUvLookup(leaf, face.center, face.normal);
    if (stored) return stored;
    if (leaf.boxUvSize !== undefined && leaf.boxUvSize > 0) return textureUvProjectAxis(face.normal, leaf.boxUvSize);
    if (leaf.uvAnchor) return solidScriptFaceUvDefault(face.normal, leaf.uvAnchor);
  }
  return orientDefaultFaceSurface(createDefaultFaceSurface(DEFAULT_CHECKER_TEXTURE_ID), face.normal).uv;
}

/**
 * Finds a stored matrix whose plane matches a point and normal.
 *
 * @param leaf Solid.
 * @param point A point on the face, in script space.
 * @param normal Face normal in script space.
 * @returns Matrix, or null when none matches.
 */
export function solidScriptFaceUvLookup(
  leaf: SolidScriptShapeSolid,
  point: THREE.Vector3,
  normal: THREE.Vector3,
): SurfaceUvMatrix | null {
  for (const record of leaf.faceUvs ?? []) {
    if (
      record.normal.dot(normal) >= SOLID_SCRIPT_FACE_UV_ALIGN &&
      Math.abs(record.normal.dot(record.point.clone().sub(point))) <= SOLID_SCRIPT_FACE_UV_GAP
    )
      return record.uv;
  }
  return null;
}

/**
 * Reads the UV of every corner of a face, from stored records, mesh corners, or
 * the default mapping.
 *
 * @param face Face facts.
 * @returns U and V of each corner, in order.
 */
export function solidScriptFaceCornerUvs(face: SolidScriptFaceFacts): [number, number][] {
  const leaf = face.leaf;
  if (leaf.kind === 'mesh') {
    const stored = leaf.uvs[face.index];
    if (stored && stored.length === face.corners.length) return stored.map(([u, v]) => [u, v]);
  }
  const matrix = solidScriptFaceUvMatrix(face);
  return face.corners.map((corner) => textureUvProjectPoint(matrix, corner));
}

/**
 * Writes per-corner UVs onto a mesh face.
 *
 * @param leaf Mesh.
 * @param index Face index.
 * @param uvs Corner coordinates in order.
 * @returns Mesh with those coordinates.
 */
export function solidScriptMeshFaceUvsWrite(
  leaf: SolidScriptShapeMesh,
  index: number,
  uvs: readonly [number, number][],
): SolidScriptShapeMesh {
  const next = leaf.uvs.map((entry, entryIndex) =>
    entryIndex === index ? uvs.map(([u, v]) => [u, v] as [number, number]) : entry,
  );
  return { ...leaf, uvs: next };
}

/**
 * Bounds center of a solid or mesh, in script space.
 *
 * @param leaf Solid or mesh.
 * @returns Center.
 */
export function solidScriptLeafCenter(leaf: SolidScriptGeometryLeaf): THREE.Vector3 {
  const points = leaf.kind === 'solid' ? leaf.points : leaf.points;
  const box = new THREE.Box3().setFromPoints(points);
  return box.getCenter(new THREE.Vector3());
}

/**
 * Reads a list of corner UVs from a value, such as a list of vectors; Z is
 * ignored.
 *
 * @param value Value.
 * @returns U and V of each corner.
 */
export function solidScriptUvsFromValue(value: SolidScriptValue): [number, number][] {
  const single = solidScriptUvPair(value);
  if (single) return [single];
  if (!Array.isArray(value) || value.length === 0)
    throw new Error('Face.UVs needs a list of U and V pairs, one per corner');
  return value.map((item, index) =>
    solidScriptUvRequire(item, `Face.UVs item ${index} needs two or three numbers, such as 0, 0`),
  );
}

/**
 * Reads one UV from a vector of two or three numbers, or from text of those
 * numbers; Z is ignored. A list of one such value is read as that UV.
 *
 * @param value Value.
 * @returns U and V, or undefined when the value is no UV.
 */
export function solidScriptUvPair(value: SolidScriptValue): [number, number] | undefined {
  const vector = solidScriptVectorReadWritten(value);
  if (vector) return [vector[0], vector[1]];
  return Array.isArray(value) && value.length === 1 ? solidScriptUvPair(value[0]) : undefined;
}

/**
 * Reads one UV, stopping with a message when the value is no UV.
 *
 * @param value Value.
 * @param problem Message when it is no UV.
 * @returns U and V.
 */
export function solidScriptUvRequire(value: SolidScriptValue, problem: string): [number, number] {
  const uv = solidScriptUvPair(value);
  if (!uv) throw new Error(problem);
  return uv;
}

/**
 * Tells whether a value is a list of UV pairs, such as [0, 0], [1, 0], rather
 * than one UV of two or three numbers.
 *
 * @param value Value.
 * @returns True when at least one item is a UV pair and the value is not one
 *   UV.
 */
export function solidScriptUvsLooksLikeList(value: SolidScriptValue): boolean {
  if (!Array.isArray(value) || solidScriptUvPair(value)) return false;
  return value.some((item) => solidScriptUvPair(item) !== undefined);
}

/**
 * How close a fitted UV must be to each given corner, or the mapping is not
 * planar.
 */
const SOLID_SCRIPT_FACE_UV_FIT = 1e-4;

/**
 * Fits a planar UV matrix to corner UVs of a face, or stops when they are not a
 * planar mapping.
 *
 * @param face Face facts.
 * @param uvs Corner UVs in order.
 * @returns Fitted record.
 */
export function solidScriptFaceUvsFit(face: SolidScriptFaceFacts, uvs: readonly [number, number][]): SolidScriptFaceUv {
  if (uvs.length !== face.corners.length)
    throw new Error(`Face.UVs needs ${face.corners.length} corners, not ${uvs.length}`);
  const samples = face.corners.map((corner, index) => {
    const uv = uvs[index];
    if (!uv) throw new Error('Face.UVs needs a U and V for every corner');
    return { world: corner, u: uv[0], v: uv[1] };
  });
  const fitted = fitSurfaceUvMatrixFromWorldSamples(samples);
  if (!fitted || !solidScriptFaceUvsFitClose(fitted, samples))
    throw new Error('those UVs do not lie on a plane, so they cannot be stored on a solid face');
  return solidScriptFaceUvRecord(face, fitted);
}

/**
 * Tells whether a fitted matrix reproduces every sample.
 *
 * @param fitted Matrix.
 * @param samples Corner samples.
 * @returns True when every sample is close enough.
 */
function solidScriptFaceUvsFitClose(
  fitted: SurfaceUvMatrix,
  samples: readonly { world: THREE.Vector3; u: number; v: number }[],
): boolean {
  return samples.every((sample) => {
    const got = fitted.project(sample.world);
    return Math.hypot(got.u - sample.u, got.v - sample.v) <= SOLID_SCRIPT_FACE_UV_FIT;
  });
}
