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
   * Face corners of each brush of the group, in compile order; null when some
   * brush's corners are not cached.
   */
  parts: readonly (readonly number[])[] | null;
  /**
   * Per face: corner count, model-space normal, smoothing class, then the
   * model-space corners; the parts joined, built when first compared.
   */
  input: number[] | null;
  /** Corners welded from the input. */
  corners: ModifierSmoothCorners;
}

/** Groups each solid built last, reused while their face corners stay the same. */
const modifierSmoothGroupsByScope = new Map<string, Map<string, ModifierSmoothGroupBuilt>>();

/**
 * Face corners collected from a modifier-tagged brush, with what they depend
 * on.
 */
interface ModifierSmoothCollected {
  /** Smoothing the corners were collected with. */
  tag: ModifierSmoothTag;
  /** Convex brush the corners were read from. */
  brush: SolidBrushInstance['brush'];
  /** Its vertex list. */
  vertices: SolidBrushInstance['brush']['vertices'];
  /** Model-space matrix the corners were placed with. */
  matrix: readonly number[];
  /** Collected face corners. */
  part: readonly number[];
}

/**
 * Face corners of brushes a modifier made or reshaped, reused while the brush,
 * its smoothing and its model-space matrix stay the same; such brushes are
 * replaced, not edited, when their modifier runs again.
 */
const modifierSmoothCollectedByBrush = new WeakMap<SolidBrushInstance, ModifierSmoothCollected>();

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
  const collecting = new Map<string, ModifierSmoothGroupCollecting>();
  const tagged: { brush: SolidBrushInstance; tag: ModifierSmoothTag }[] = [];
  for (const brush of instances) {
    const tag = modifierSmoothTagOf(brush);
    if (!tag) continue;
    let group = collecting.get(tag.group);
    if (!group) collecting.set(tag.group, (group = { parts: [], input: null }));
    modifierSmoothGroupAppend(group, brush, tag);
    tagged.push({ brush, tag });
  }
  const previous = modifierSmoothGroupsByScope.get(scopeId);
  const groups = new Map<string, ModifierSmoothGroupBuilt>();
  for (const [group, built] of collecting) groups.set(group, modifierSmoothGroupReuse(previous?.get(group), built));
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
 * A group being collected: the cached corners of each brush while every brush
 * so far is modifier-tagged, else the joined input.
 */
interface ModifierSmoothGroupCollecting {
  /** Face corners of each brush, while input is null. */
  parts: (readonly number[])[];
  /** Joined input once a brush without cacheable corners joined. */
  input: number[] | null;
}

/**
 * Adds a brush's face corners to a group. Modifier-tagged brushes seen by an
 * earlier compile add their cached corners; a new one, or a brush with
 * smoothing stored in its faces, which can be edited in place, is collected
 * straight into the joined input.
 *
 * @param group Group being collected.
 * @param brush Brush.
 * @param tag Its smoothing.
 */
function modifierSmoothGroupAppend(
  group: ModifierSmoothGroupCollecting,
  brush: SolidBrushInstance,
  tag: ModifierSmoothTag,
): void {
  const cacheable = modifierSmoothTags.get(brush) === tag && modifierSmoothSeenBefore(brush);
  if (cacheable && !group.input) {
    group.parts.push(modifierSmoothBrushCorners(brush, tag));
    return;
  }
  if (!group.input) {
    group.input = modifierSmoothJoin(group.parts);
    group.parts = [];
  }
  if (!cacheable) {
    modifierSmoothCornersCollect(group.input, brush, tag, brush.getModelSpaceMatrix());
    return;
  }
  for (const value of modifierSmoothBrushCorners(brush, tag)) group.input.push(value);
}

/**
 * Modifier-tagged brushes published once, whose corners get cached when seen
 * again.
 */
const modifierSmoothSeen = new WeakSet<SolidBrushInstance>();

/**
 * Returns whether a brush was published by an earlier compile, marking it seen.
 * Brushes a modifier rebuilds on every compile are then collected straight into
 * their group, without a cache entry they would never reuse.
 *
 * @param brush Modifier-tagged brush.
 * @returns True from its second compile on.
 */
function modifierSmoothSeenBefore(brush: SolidBrushInstance): boolean {
  if (modifierSmoothSeen.has(brush)) return true;
  modifierSmoothSeen.add(brush);
  return false;
}

/**
 * Keeps a group's welded corners when its face corners equal the last
 * compile's, else welds them again.
 *
 * @param kept Group built by the last compile, if any.
 * @param group Group collected now.
 * @returns Group to publish.
 */
function modifierSmoothGroupReuse(
  kept: ModifierSmoothGroupBuilt | undefined,
  group: ModifierSmoothGroupCollecting,
): ModifierSmoothGroupBuilt {
  const { parts } = group;
  if (
    !group.input &&
    kept?.parts &&
    kept.parts.length === parts.length &&
    kept.parts.every((part, index) => part === parts[index])
  )
    return kept;
  const input = group.input ?? modifierSmoothJoin(parts);
  const keptParts = group.input ? null : parts;
  if (kept && modifierSmoothInputSame(modifierSmoothGroupInput(kept), input))
    return { parts: keptParts, input, corners: kept.corners };
  return { parts: keptParts, input, corners: modifierSmoothGroupBuild(input) };
}

/**
 * Joins face corner parts into one input. Pushing into a fresh literal keeps an
 * unboxed double array, which Array.prototype.flat does not guarantee.
 *
 * @param parts Face corners per brush.
 * @returns Joined input.
 */
function modifierSmoothJoin(parts: readonly (readonly number[])[]): number[] {
  const input: number[] = [];
  for (const part of parts) for (const value of part) input.push(value);
  return input;
}

/**
 * Returns a group's joined input, joining its parts on first use.
 *
 * @param group Built group.
 * @returns Group input.
 */
function modifierSmoothGroupInput(group: ModifierSmoothGroupBuilt): number[] {
  group.input ??= modifierSmoothJoin(group.parts ?? []);
  return group.input;
}

/**
 * Returns every face corner of a brush in model space, reusing the corners of a
 * modifier-tagged brush while nothing they depend on changed.
 *
 * @param brush Brush.
 * @param tag Its smoothing.
 * @returns Face corners.
 */
function modifierSmoothBrushCorners(brush: SolidBrushInstance, tag: ModifierSmoothTag): readonly number[] {
  const matrix = brush.getModelSpaceMatrix();
  const cached = modifierSmoothCollectedByBrush.get(brush);
  if (
    cached &&
    cached.tag === tag &&
    cached.brush === brush.brush &&
    cached.vertices === brush.brush.vertices &&
    cached.matrix.every((value, index) => Object.is(value, matrix.elements[index]))
  )
    return cached.part;
  const part: number[] = [];
  modifierSmoothCornersCollect(part, brush, tag, matrix);
  if (modifierSmoothTags.get(brush) === tag) {
    const { vertices } = brush.brush;
    modifierSmoothCollectedByBrush.set(brush, {
      tag,
      brush: brush.brush,
      vertices,
      matrix: [...matrix.elements],
      part,
    });
  }
  return part;
}

/**
 * Appends every face corner of a brush, in model space, to a group's input.
 *
 * @param input Group input.
 * @param brush Brush.
 * @param tag Its smoothing.
 * @param matrix Brush model-space matrix.
 */
function modifierSmoothCornersCollect(
  input: number[],
  brush: SolidBrushInstance,
  tag: ModifierSmoothTag,
  matrix: THREE.Matrix4,
): void {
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
 * @returns Welded corners.
 */
function modifierSmoothGroupBuild(input: readonly number[]): ModifierSmoothCorners {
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
  return corners;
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
