import * as THREE from 'three';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import type { FaceSurfaceSmooth } from '@/texture/uv_matrix/face_surface_description.js';
import type { SolidBrushMeshChunk } from '@/solid/mesh/solid_brush_mesh_chunk.js';
import { ModifierSmoothCorners, type ModifierSmoothFace } from './modifier_smooth_corners.js';

/** Smoothing class of faces that always stay flat, such as caps. */
export const MODIFIER_SMOOTH_FLAT = -1;

/** How a brush is smooth shaded. */
export interface ModifierSmoothTag {
  /** Brushes of one group blend normals where they meet. */
  group: string;
  /**
   * Faces meeting at less than this angle, in degrees, shade smoothly; 0 is
   * flat.
   */
  maxAngle: number;
  /** Smoothing class per face; absent means one class for every face. */
  classes?: readonly number[] | undefined;
}

/** What a brush's chunk needs to smooth its normals. */
interface ModifierSmoothRecord {
  /** Cosine of the max angle. */
  cosine: number;
  /** Smoothing class per face, or undefined. */
  classes: readonly number[] | undefined;
  /** Corners of the whole group. */
  corners: ModifierSmoothCorners;
}

/** Smoothing of the brushes a modifier made or reshaped. */
const modifierSmoothTags = new WeakMap<SolidBrushInstance, ModifierSmoothTag>();

/** Published smoothing per brush id. */
const modifierSmoothRecords = new Map<string, ModifierSmoothRecord>();

/** Brush ids each solid published last, to drop them on the next compile. */
const modifierSmoothIdsByScope = new Map<string, string[]>();

/**
 * Marks a brush as smooth shaded.
 *
 * @param brush Brush made by a modifier.
 * @param tag Smoothing.
 */
export function modifierSmoothTagSet(brush: SolidBrushInstance, tag: ModifierSmoothTag): void {
  modifierSmoothTags.set(brush, tag);
}

/**
 * Returns the smoothing of a brush.
 *
 * @param brush Brush.
 * @returns Smoothing, or undefined when flat.
 */
export function modifierSmoothTagOf(brush: SolidBrushInstance): ModifierSmoothTag | undefined {
  return modifierSmoothTags.get(brush) ?? modifierSmoothTagStored(brush);
}

/**
 * Reads smoothing stored in a brush's faces, such as a baked column. Faces of
 * another group or without smoothing stay flat.
 *
 * @param brush Brush.
 * @returns Smoothing, or undefined when no face stores any.
 */
function modifierSmoothTagStored(brush: SolidBrushInstance): ModifierSmoothTag | undefined {
  const faces = brush.faceSmoothing();
  const first = faces.find((smooth) => smooth !== undefined);
  if (!first) return undefined;
  const classes = faces.map((smooth) => (smooth?.group === first.group ? smooth.smoothClass : MODIFIER_SMOOTH_FLAT));
  return { group: first.group, maxAngle: first.maxAngle, classes };
}

/**
 * Lists a brush's smoothing as one entry per face, for storing in its faces.
 *
 * @param brush Brush.
 * @returns Smoothing per face; empty when flat.
 */
export function modifierSmoothFaces(brush: SolidBrushInstance): (FaceSurfaceSmooth | undefined)[] {
  const tag = modifierSmoothTagOf(brush);
  if (!tag || tag.maxAngle <= 0) return [];
  const { group, maxAngle } = tag;
  return brush.brush.faces.map((_, index) => ({ group, maxAngle, smoothClass: tag.classes?.[index] ?? 0 }));
}

/**
 * Carries smoothing over to a copy or reshaped stand-in with the same faces.
 *
 * @param source Original brush.
 * @param copy Copy.
 */
export function modifierSmoothTagCopy(source: SolidBrushInstance, copy: SolidBrushInstance): void {
  const tag = modifierSmoothTagOf(source);
  if (tag) modifierSmoothTags.set(copy, tag);
}

/** Corners of one smoothing group and the face corners they were built from. */
interface ModifierSmoothGroupBuilt {
  /**
   * Per face: corner count, model-space normal, smoothing class, then the
   * model-space corners.
   */
  input: number[];
  /** Corners welded from the input. */
  corners: ModifierSmoothCorners;
}

/** Groups each solid built last, reused while their face corners stay the same. */
const modifierSmoothGroupsByScope = new Map<string, Map<string, ModifierSmoothGroupBuilt>>();

/**
 * Publishes the smoothing of a solid's final brushes for its mesh chunks. A
 * group whose face corners are exactly those of the last compile keeps the
 * corners it welded then, so a drag elsewhere does not reweld every generated
 * piece.
 *
 * @param scopeId Solid identity.
 * @param instances Final brushes of the compile.
 */
export function modifierSmoothPublish(scopeId: string, instances: readonly SolidBrushInstance[]): void {
  for (const id of modifierSmoothIdsByScope.get(scopeId) ?? []) modifierSmoothRecords.delete(id);
  const inputs = new Map<string, number[]>();
  const tagged: { brush: SolidBrushInstance; tag: ModifierSmoothTag }[] = [];
  for (const brush of instances) {
    const tag = modifierSmoothTagOf(brush);
    if (!tag) continue;
    const input = inputs.get(tag.group) ?? [];
    inputs.set(tag.group, input);
    modifierSmoothCornersCollect(input, brush, tag);
    tagged.push({ brush, tag });
  }
  const previous = modifierSmoothGroupsByScope.get(scopeId);
  const groups = new Map<string, ModifierSmoothGroupBuilt>();
  for (const [group, input] of inputs) {
    const kept = previous?.get(group);
    groups.set(group, kept && modifierSmoothInputSame(kept.input, input) ? kept : modifierSmoothGroupBuild(input));
  }
  const ids: string[] = [];
  for (const { brush, tag } of tagged) {
    const cosine = Math.cos(THREE.MathUtils.degToRad(Math.min(tag.maxAngle, 180)));
    modifierSmoothRecords.set(brush.id, { cosine, classes: tag.classes, corners: groups.get(tag.group)!.corners });
    ids.push(brush.id);
  }
  modifierSmoothIdsByScope.set(scopeId, ids);
  modifierSmoothGroupsByScope.set(scopeId, groups);
}

/**
 * Appends every face corner of a brush, in model space, to a group's input.
 *
 * @param input Group input.
 * @param brush Brush.
 * @param tag Its smoothing.
 */
function modifierSmoothCornersCollect(input: number[], brush: SolidBrushInstance, tag: ModifierSmoothTag): void {
  const matrix = brush.getModelSpaceMatrix();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
  const { faces, planes, wingEdges, vertices } = brush.brush;
  const normal = new THREE.Vector3();
  const point = new THREE.Vector3();
  faces.forEach((face, index) => {
    const plane = planes[index];
    if (!plane) return;
    normal.copy(plane.normal).applyMatrix3(normalMatrix).normalize();
    input.push(face.edgeCount, normal.x, normal.y, normal.z, tag.classes?.[index] ?? 0);
    const lastEdge = face.firstEdge + face.edgeCount;
    for (let edge = face.firstEdge; edge < lastEdge; edge++) {
      point.copy(vertices[wingEdges[edge]!.vertexIndex]!).applyMatrix4(matrix);
      input.push(point.x, point.y, point.z);
    }
  });
}

/**
 * Welds a group's corners from its input.
 *
 * @param input Group input.
 * @returns Input and corners.
 */
function modifierSmoothGroupBuild(input: number[]): ModifierSmoothGroupBuilt {
  const corners = new ModifierSmoothCorners();
  let at = 0;
  while (at < input.length) {
    const count = input[at]!;
    const normal = new THREE.Vector3(input[at + 1], input[at + 2], input[at + 3]);
    const smoothClass = input[at + 4]!;
    at += 5;
    for (let vertex = 0; vertex < count; vertex++, at += 3)
      corners.add(new THREE.Vector3(input[at], input[at + 1], input[at + 2]), { normal, smoothClass });
  }
  return { input, corners };
}

/**
 * Returns whether two group inputs hold the very same numbers, telling zero
 * from negative zero.
 *
 * @param a First input.
 * @param b Second input.
 * @returns True when equal.
 */
function modifierSmoothInputSame(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) if (!Object.is(a[index], b[index])) return false;
  return true;
}

/**
 * Returns whether a final brush has an explicit smoothing setting, including
 * zero degrees which deliberately keeps its faces flat.
 *
 * @param brushId Final brush identity.
 * @returns Whether a smoothing modifier owns its normals.
 */
export function modifierSmoothHas(brushId: string): boolean {
  return modifierSmoothRecords.has(brushId);
}

/**
 * Smooths the normals of a brush's mesh chunk where it is smooth shaded.
 *
 * @param brushId Brush id.
 * @param chunk Model-space chunk whose sources still use the brush's face
 *   indices.
 */
export function modifierSmoothApply(brushId: string, chunk: SolidBrushMeshChunk): void {
  const record = modifierSmoothRecords.get(brushId);
  if (!record) return;
  const point = new THREE.Vector3();
  for (let vertex = 0; vertex < chunk.vertexCount; vertex++) {
    const face = chunk.triangleSources[Math.floor(vertex / 3)]?.surfaceIndex ?? -1;
    const smoothClass = record.classes?.[face] ?? 0;
    if (smoothClass === MODIFIER_SMOOTH_FLAT) continue;
    const own = new THREE.Vector3().fromArray(chunk.normals, vertex * 3);
    point.fromArray(chunk.positions, vertex * 3);
    const normal = modifierSmoothCornerNormal(record.corners.facesAt(point), own, smoothClass, record.cosine);
    if (normal) normal.toArray(chunk.normals, vertex * 3);
  }
}

/**
 * Averages the distinct normals of the faces at a corner that are in the same
 * class and within the max angle of the vertex's own face. Pairs of opposite
 * faces are touching insides between pieces and are skipped.
 *
 * @param faces Faces at the corner.
 * @param own The vertex's own face normal.
 * @param smoothClass The vertex's face class.
 * @param cosine Cosine of the max angle.
 * @returns Smooth normal, or null to keep the flat one.
 */
function modifierSmoothCornerNormal(
  faces: readonly ModifierSmoothFace[],
  own: THREE.Vector3,
  smoothClass: number,
  cosine: number,
): THREE.Vector3 | null {
  const seen: THREE.Vector3[] = [];
  for (const face of faces) {
    if (face.smoothClass !== smoothClass || face.normal.dot(own) < cosine - 1e-9) continue;
    if (faces.some((other) => other.normal.dot(face.normal) < -0.9999)) continue;
    if (!seen.some((normal) => normal.dot(face.normal) > 0.999999)) seen.push(face.normal);
  }
  if (seen.length < 2) return null;
  return seen.reduce((sum, normal) => sum.add(normal), new THREE.Vector3()).normalize();
}
