import type * as THREE from 'three';
import type { SolidScriptShapeMesh } from './solid_script_mesh.js';
import type { SurfaceUvMatrix } from '@/texture/uv_matrix/surface_uv_matrix.js';
import type { SolidScriptGroupMode, SolidScriptMode } from './solid_script_mode.js';
import { solidScriptPathSample, solidScriptPathStraight, type SolidScriptPath } from './solid_script_path_model.js';

/** Boolean operation of a shape group. */
export type SolidScriptBooleanOperation = 'union' | 'difference' | 'intersection';

/**
 * Convex 3D solid in script space (the editor's axes, Y up): its corners and
 * faces, which become the brush as they are.
 */
export interface SolidScriptShapeSolid {
  kind: 'solid';
  points: THREE.Vector3[];
  /** Faces as loops of corner numbers, counter-clockwise seen from outside. */
  faces: number[][];
  label: string;
  /**
   * How this brush combines with the ones before it; none inherits Additive
   * inside a Group or Part, and otherwise the insertion Mode of the run.
   * Reading [Brush.Mode] returns that effective Mode, not an empty value.
   */
  mode?: SolidScriptMode;
  /**
   * What built it, for the names its faces get, such as "stairs +x" for a step
   * of a Stairs block; none for plain shapes.
   */
  role?: string;
  /** Texture of every face, from a Texture block; none keeps the default. */
  texture?: string;
  /** Textures of single faces, from Texture Faces; they win over texture. */
  faceTextures?: SolidScriptFaceTexture[];
  /** Smooth shading of single faces, from Shade Smooth; later ones win. */
  faceSmooth?: SolidScriptFaceSmooth[];
  /**
   * Metres of one box-projection repeat; when set and faceUvs is absent, faces
   * keep a box projection and the solid stays a brush.
   */
  boxUvSize?: number;
  /**
   * Texture coordinates of single faces, stored as a mapping in script space so
   * a move, turn or scale keeps them on the face.
   */
  faceUvs?: SolidScriptFaceUv[];
  /** Tags the operations that built faces gave them, such as Bevel. */
  faceTags?: SolidScriptFaceTag[];
  /**
   * How textures follow a move and whether lettering stays readable, from
   * Transform UVs or Input Objects; none keeps the defaults.
   */
  uvPolicy?: SolidScriptUvPolicy;
  /**
   * Accumulated pose applied to face mappings while textures moved with the
   * solid. Transform UVs World Aligned uses it to lock textures in the world
   * from the current script-space position, then drops it.
   */
  uvCarry?: THREE.Matrix4;
  /**
   * Point in script space that faces without a mapping measure their texture
   * from: the box's lowest corner where the solid was built, taken along by
   * every move and turn its texture follows. None measures from the box's
   * lowest corner.
   */
  uvAnchor?: THREE.Vector3;
  /**
   * The received brush this solid passes on, from Input Objects; none for built
   * shapes.
   */
  received?: SolidScriptReceived;
  /** Plane that last clipped this solid, in script space; none if uncut. */
  clippedBy?: { normal: THREE.Vector3; constant: number };
}

/**
 * How a solid's textures follow a move, and whether lettering stays readable on
 * a mirrored copy.
 */
export interface SolidScriptUvPolicy {
  /** 'copied' moves textures with the solid; 'world' keeps them in place. */
  textures?: 'copied' | 'world';
  /** False leaves lettering reversed on a mirrored copy; missing means unset. */
  readable?: boolean;
  /** UV tiles added along U. */
  shiftU?: number;
  /** UV tiles added along V. */
  shiftV?: number;
}

/**
 * A brush a modifier received, passed on by Input Objects and moved by the
 * blocks around it.
 */
export interface SolidScriptReceived {
  /** Index of the brush among those received. */
  index: number;
  /** Script-space move applied to it. */
  matrix: THREE.Matrix4;
  /** 'copied' moves its textures with it; 'world' keeps them where they are. */
  textures: 'copied' | 'world';
  /** False leaves lettering reversed on a mirrored copy; missing means true. */
  readable?: boolean;
  /** UV tiles added along U for this pass. */
  shiftU?: number;
  /** UV tiles added along V for this pass. */
  shiftV?: number;
  /**
   * Script-space clip plane applied before this pass, when Clip rewrote the
   * brush.
   */
  clip?: { normal: readonly [number, number, number]; constant: number };
}

/** A UV mapping given to one face of a solid, found again by its plane. */
export interface SolidScriptFaceUv {
  /** A point on the face, in script space. */
  point: THREE.Vector3;
  /** Unit direction the face looks, in script space. */
  normal: THREE.Vector3;
  /** UV matrix in script space. */
  uv: SurfaceUvMatrix;
}

/**
 * Smooth shading a line gave one face, found again as the face on its plane
 * that holds the point.
 */
export interface SolidScriptFaceSmooth {
  /** A point on the face, in script space. */
  point: THREE.Vector3;
  /** Unit direction the face looks, in script space. */
  normal: THREE.Vector3;
  /** Degrees up to which it blends with the faces around it; 0 is flat. */
  angle: number;
}

/** A texture given to one face of a solid, found again by its plane. */
export interface SolidScriptFaceTexture {
  /** A point on the face, in script space. */
  point: THREE.Vector3;
  /** Unit direction the face looks, in script space. */
  normal: THREE.Vector3;
  /** Library texture name. */
  texture: string;
}

/**
 * Finds the texture Texture Faces gave a face: the last record on the face's
 * plane that looks the same way.
 *
 * @param textures Face texture records.
 * @param normal Unit direction the face looks.
 * @param center A point on the face.
 * @returns Library texture name, or undefined when none was given.
 */
export function solidScriptFaceTextureOwn(
  textures: readonly SolidScriptFaceTexture[],
  normal: THREE.Vector3,
  center: THREE.Vector3,
): string | undefined {
  return [...textures]
    .reverse()
    .find(
      (texture) =>
        texture.normal.dot(normal) >= 0.99 && Math.abs(texture.point.clone().sub(center).dot(normal)) <= 1e-3,
    )?.texture;
}

/**
 * A tag an operation gave the face it built, found again as the face on its
 * plane that holds the point.
 */
export interface SolidScriptFaceTag {
  /** A point inside the face, in script space. */
  point: THREE.Vector3;
  /** Unit direction the face looks, in script space. */
  normal: THREE.Vector3;
  /** Tag, such as Bevel. */
  tag: string;
}

/**
 * A closed flat Path in the drawing plane of Linear Extrude, Rotate Extrude or
 * Offset, which fill it.
 */
export interface SolidScriptShapePolygon {
  kind: 'polygon';
  path: SolidScriptPath<[number, number]>;
  label: string;
}

/**
 * Creates the leaf of a closed flat Path whose every stretch is straight.
 *
 * @param points Corners in the drawing plane.
 * @param label Name.
 * @returns Leaf.
 */
export function solidScriptShapePolygon(points: readonly [number, number][], label: string): SolidScriptShapePolygon {
  return { kind: 'polygon', path: solidScriptPathStraight(points, true), label };
}

/**
 * Samples the corners of a closed flat Path, as every reader of one does.
 *
 * @param leaf Leaf.
 * @returns Corners in the drawing plane.
 */
export function solidScriptShapePolygonPoints(leaf: SolidScriptShapePolygon): [number, number][] {
  return solidScriptPathSample(leaf.path);
}

/** Boolean combination of child shapes; the first child of a difference is kept. */
export interface SolidScriptShapeBoolean {
  kind: 'boolean';
  operation: SolidScriptBooleanOperation;
  children: SolidScriptShape[];
  label: string;
}

/** A Part or Group: a CSG group whose Mode is the group's scene operation. */
export interface SolidScriptShapeGroup {
  kind: 'group';
  label: string;
  mode: SolidScriptGroupMode;
  children: SolidScriptShape[];
}

/** Node of an evaluated shape tree. */
export type SolidScriptShape =
  | SolidScriptShapeSolid
  | SolidScriptShapePolygon
  | SolidScriptShapeMesh
  | SolidScriptShapeBoolean
  | SolidScriptShapeGroup;

/** A shape that is not a boolean or CSG group. */
export type SolidScriptShapeLeaf = SolidScriptShapeSolid | SolidScriptShapePolygon | SolidScriptShapeMesh;

/**
 * Tells whether a shape holds children: a boolean join or a Part or Group.
 *
 * @param shape Shape.
 * @returns Its children, or undefined when it is a leaf.
 */
export function solidScriptShapeNested(shape: SolidScriptShape): readonly SolidScriptShape[] | undefined {
  return shape.kind === 'boolean' || shape.kind === 'group' ? shape.children : undefined;
}

/**
 * Tells whether a shape is a leaf, not a boolean join or a CSG group.
 *
 * @param shape Shape.
 * @returns True when it has no children.
 */
export function solidScriptShapeIsLeaf(shape: SolidScriptShape): shape is SolidScriptShapeLeaf {
  return shape.kind !== 'boolean' && shape.kind !== 'group';
}

/**
 * Wraps shapes in a CSG group with a Mode. An empty list stays empty.
 *
 * @param children Shapes inside the group.
 * @param label Name of the group.
 * @param mode How the group combines with the objects before it.
 * @returns The group, or null when there are no children.
 */
export function solidScriptShapeGrouped(
  children: readonly SolidScriptShape[],
  label: string,
  mode: SolidScriptGroupMode,
): SolidScriptShapeGroup | null {
  if (children.length === 0) return null;
  return { kind: 'group', label, mode, children: [...children] };
}

/**
 * Wraps shapes into one shape: the single shape itself, or a union.
 *
 * @param shapes Shapes.
 * @param label Label for a created union.
 * @returns Shape, or null when there are none.
 */
export function solidScriptShapeJoin(shapes: SolidScriptShape[], label: string): SolidScriptShape | null {
  if (shapes.length === 0) return null;
  if (shapes.length === 1) return shapes[0] ?? null;
  return { kind: 'boolean', operation: 'union', children: shapes, label };
}

/**
 * Maps every leaf of a shape tree, keeping the boolean structure.
 *
 * @param shape Shape tree.
 * @param map Leaf mapper.
 * @returns Mapped tree.
 */
export function solidScriptShapeMapLeaves(
  shape: SolidScriptShape,
  map: (leaf: SolidScriptShapeLeaf) => SolidScriptShape,
): SolidScriptShape {
  if (solidScriptShapeIsLeaf(shape)) return map(shape);
  return { ...shape, children: shape.children.map((child) => solidScriptShapeMapLeaves(child, map)) };
}

/**
 * Lists the leaves that add material, skipping cut-away children of
 * differences.
 *
 * @param shape Shape tree.
 * @returns Leaves.
 */
export function solidScriptShapeLeavesPositive(shape: SolidScriptShape): SolidScriptShapeLeaf[] {
  if (solidScriptShapeIsLeaf(shape)) return [shape];
  const children =
    shape.kind === 'boolean' && shape.operation === 'difference' ? shape.children.slice(0, 1) : shape.children;
  return children.flatMap(solidScriptShapeLeavesPositive);
}

/**
 * Counts the leaves of a shape tree.
 *
 * @param shape Shape tree.
 * @returns Leaf count.
 */
export function solidScriptShapeLeafCount(shape: SolidScriptShape): number {
  const nested = solidScriptShapeNested(shape);
  return nested ? nested.reduce((sum, child) => sum + solidScriptShapeLeafCount(child), 0) : 1;
}

/** Key of the optional Name of a shape line, which the Of fields find it by. */
export const SOLID_SCRIPT_SHAPE_NAME_KEY = 'label';

/**
 * Finds the shapes with a Name, in any case: a named group counts whole,
 * otherwise its children are searched.
 *
 * @param shapes Shapes.
 * @param name Name to find.
 * @returns Shapes with that name, in order.
 */
export function solidScriptShapesNamed(shapes: readonly SolidScriptShape[], name: string): SolidScriptShape[] {
  const wanted = name.trim().toLowerCase();
  return shapes.flatMap((shape): SolidScriptShape[] => {
    if (shape.label.toLowerCase() === wanted) return [shape];
    const nested = solidScriptShapeNested(shape);
    return nested ? solidScriptShapesNamed(nested, name) : [];
  });
}

/**
 * Returns a received brush as a plain built one, once a line changed it.
 *
 * @param leaf Received brush.
 * @returns The same brush without its received mark.
 */
export function solidScriptLeafUnreceived(leaf: SolidScriptShapeSolid): SolidScriptShapeSolid {
  const { received: _received, ...built } = leaf;
  return built;
}

/**
 * A later version of a received solid: keeps the pass record when the received
 * matrix changed, as Move and Matrix do, or when only Mode changed; otherwise
 * drops it, as Clip does.
 *
 * @param leaf Solid or mesh being replaced.
 * @param found Replacement.
 * @returns Replacement, without a received record when the shape itself
 *   changed.
 */
export function solidScriptLeafRewritten(
  leaf: SolidScriptShapeSolid | SolidScriptShapeMesh,
  found: SolidScriptShapeSolid | SolidScriptShapeMesh,
): SolidScriptShapeSolid | SolidScriptShapeMesh {
  if (found.kind !== 'solid' || !found.received) return found;
  if (leaf.kind === 'solid' && leaf.received && !leaf.received.matrix.equals(found.received.matrix)) return found;
  if (solidScriptLeafModeOnly(leaf, found)) return found;
  return solidScriptLeafUnreceived(found);
}

/**
 * Tells whether two solids differ only by Mode, so the host can still pass the
 * original brush on.
 *
 * @param leaf Solid or mesh being replaced.
 * @param found Replacement.
 * @returns True when both are solids and every other field is the same.
 */
function solidScriptLeafModeOnly(
  leaf: SolidScriptShapeSolid | SolidScriptShapeMesh,
  found: SolidScriptShapeSolid | SolidScriptShapeMesh,
): boolean {
  if (leaf.kind !== 'solid' || found.kind !== 'solid') return false;
  return solidScriptRecordsMatch(solidScriptSolidExceptMode(leaf), solidScriptSolidExceptMode(found));
}

/**
 * Returns a solid without its Mode field.
 *
 * @param solid Solid.
 * @returns The other fields.
 */
function solidScriptSolidExceptMode(solid: SolidScriptShapeSolid): Omit<SolidScriptShapeSolid, 'mode'> {
  const { mode: _mode, ...rest } = solid;
  return rest;
}

/**
 * Tells whether two records have the same keys and the same values.
 *
 * @param left First record.
 * @param right Second record.
 * @returns True when every key matches by reference or value.
 */
function solidScriptRecordsMatch(left: Record<string, unknown>, right: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) if (left[key] !== right[key]) return false;
  return true;
}

/**
 * Gives every piece of a shape the name a line was given, so an Extrude named
 * Wall builds pieces named Wall; without a name each keeps its own.
 *
 * @param shape Shape.
 * @param name Name given on the line, or an empty string.
 * @returns Shape.
 */
export function solidScriptShapeNamed(shape: SolidScriptShape, name: string): SolidScriptShape {
  if (name === '') return shape;
  if (shape.kind === 'boolean')
    return { ...shape, label: name, children: shape.children.map((child) => solidScriptShapeNamed(child, name)) };
  return { ...shape, label: name };
}
