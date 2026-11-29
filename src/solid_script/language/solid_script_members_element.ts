import type { SolidScriptGeometryLeaf } from './solid_script_geometry.js';
import { solidScriptPathHandleTypesOf } from './solid_script_path_handle_types.js';
import * as THREE from 'three';
import {
  solidScriptCornerAngles,
  solidScriptCornerPlanar,
  solidScriptCornerWarp,
  solidScriptCornerEdgeUvSplit,
  solidScriptCornerUvSplit,
} from './solid_script_members_corners.js';
import { solidScriptFaceTextureOwn } from './solid_script_shape.js';
import { solidScriptFaceIslands } from './solid_script_face_islands.js';
import { solidScriptPathHandles, solidScriptPathResolutionOf } from './solid_script_path_handles.js';
import { type SolidScriptElements } from './solid_script_elements.js';
import { type SolidScriptEdgeFacts, type SolidScriptFaceFacts } from './solid_script_geometry.js';
import { solidScriptFaceCornerUvs } from './solid_script_uvs.js';
import {
  solidScriptFaceCornerMember,
  solidScriptFaceCornersAlongEdge,
  solidScriptFaceCornersAtVertex,
  solidScriptFaceCornersOfFace,
} from './solid_script_members_face_corner.js';
import { solidScriptCurveMember } from './solid_script_curve_members.js';
import { SolidScriptCurveValue } from './solid_script_curve_value.js';
import { solidScriptNameKey } from './solid_script_name_key.js';
import { solidScriptPathLength, solidScriptPathUps } from './solid_script_path.js';
import {
  solidScriptPathSample,
  solidScriptPathSampleNormals,
  solidScriptPathSampleTilts,
  solidScriptPathWalk,
  type SolidScriptPath,
} from './solid_script_path_model.js';
import { SolidScriptElement, SolidScriptPathElement, type SolidScriptValue } from './solid_script_value.js';
import { solidScriptNumberSafe } from './solid_script_number_safe.js';

/**
 * Members of a list of brushes, faces, edges or corners that read all of it at
 * once.
 */
export const SOLID_SCRIPT_MEMBERS_BOUNDS = ['Center', 'Min', 'Max', 'Size', 'Extents'] as const;

/**
 * Rounds a number so small errors do not show, such as 0.30000000000000004.
 *
 * @param value Number.
 * @returns Rounded number.
 */
export function solidScriptMemberRound(value: number): number {
  return solidScriptNumberSafe(Math.round(value * 1e9) / 1e9);
}

/**
 * Writes a vector as a value.
 *
 * @param vector Vector.
 * @returns Three numbers.
 */
export function solidScriptMemberVector(vector: THREE.Vector3): SolidScriptValue {
  return vector.toArray().map(solidScriptMemberRound);
}

/**
 * Reads a bounds member of a box.
 *
 * @param bounds Box around the points.
 * @param member Center, Min, Max, Size or Extents, folded.
 * @returns Vector.
 */
export function solidScriptMemberBounds(bounds: THREE.Box3, member: string): SolidScriptValue {
  switch (solidScriptNameKey(member)) {
    case 'center':
      return solidScriptMemberVector(bounds.getCenter(new THREE.Vector3()));
    case 'min':
      return solidScriptMemberVector(bounds.min);
    case 'max':
      return solidScriptMemberVector(bounds.max);
    case 'size':
      return solidScriptMemberVector(bounds.getSize(new THREE.Vector3()));
    default:
      return solidScriptMemberVector(bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5));
  }
}

/**
 * Gives the way a path's up side faces at every point it passes: its stored
 * normal, or the least-turning one when none is stored.
 *
 * @param path Path.
 * @returns Unit vector per sampled point.
 */
function solidScriptMemberPathNormals(path: SolidScriptPath<number[]>): SolidScriptValue {
  const vector = ([x = 0, y = 0, z = 0]: readonly number[]): THREE.Vector3 => new THREE.Vector3(x, y, z);
  const points = solidScriptPathSample(path).map(vector);
  const stored = solidScriptPathSampleNormals(path)?.map(vector);
  return solidScriptPathUps(points, path.closed, stored).map(solidScriptMemberVector);
}

/**
 * Reads a member of a path.
 *
 * @param path Path.
 * @param member Member, folded.
 * @returns Value, or undefined when it has no such member.
 */
function solidScriptMemberPath(path: SolidScriptPath<number[]>, member: string): SolidScriptValue {
  if (member === 'points') return solidScriptPathSample(path).map((point) => point.map(solidScriptMemberRound));
  if (member === 'closed') return path.closed;
  if (member === 'tilts') return solidScriptPathSampleTilts(path).map(solidScriptMemberRound);
  if (member === 'normals') return solidScriptMemberPathNormals(path);
  if (member === 'length') return solidScriptMemberRound(solidScriptPathLength(solidScriptPathWalk(path)));
  if (member === 'resolution') return solidScriptPathResolutionOf(path);
  if (member === 'handletypesleft') return [...solidScriptPathHandleTypesOf(path).left];
  if (member === 'handletypesright') return [...solidScriptPathHandleTypesOf(path).right];
  if (member === 'handlesleft' || member === 'handlesright')
    return solidScriptPathHandles(path)[member === 'handlesleft' ? 'left' : 'right'].map((point) =>
      point.map(solidScriptMemberRound),
    );
  return undefined;
}

/**
 * Lists the faces of the given pieces once each.
 *
 * @param faces Face pieces.
 * @param elements Geometry values of the run.
 * @returns Faces.
 */
function solidScriptMemberFaceList(
  faces: readonly SolidScriptFaceFacts[],
  elements: SolidScriptElements,
): SolidScriptValue[] {
  const found: SolidScriptValue[] = [];
  for (const face of faces) {
    const made = elements.face(face);
    if (!found.includes(made)) found.push(made);
  }
  return found;
}

/**
 * Lists the edges of the given pieces once each.
 *
 * @param edges Edge pieces.
 * @param elements Geometry values of the run.
 * @returns Edges.
 */
function solidScriptMemberEdgeList(
  edges: readonly SolidScriptEdgeFacts[],
  elements: SolidScriptElements,
): SolidScriptValue[] {
  const found: SolidScriptValue[] = [];
  for (const edge of edges) {
    const made = elements.edge(edge);
    if (!found.includes(made)) found.push(made);
  }
  return found;
}

/**
 * Lists the faces on either side of edge pieces.
 *
 * @param edges Edge pieces.
 * @returns Face pieces.
 */
function solidScriptMemberEdgeFaces(edges: readonly SolidScriptEdgeFacts[]): SolidScriptFaceFacts[] {
  return edges.flatMap((edge) => edge.faces.filter((face) => face !== null));
}

/**
 * Lists the vertices of an element.
 *
 * @param element Element.
 * @param elements Geometry values of the run.
 * @param leaf Solid or mesh the element is part of.
 * @returns Vertices.
 */
function solidScriptMemberVertexList(
  element: SolidScriptElement,
  elements: SolidScriptElements,
  leaf: SolidScriptGeometryLeaf,
): SolidScriptValue[] {
  return elements.vertices(element).map((vertex) => elements.vertex(leaf, vertex));
}

/**
 * Reads a member of a brush.
 *
 * @param element Brush.
 * @param member Member, folded.
 * @param elements Geometry values of the run.
 * @param leaf Solid or mesh the element is part of.
 * @returns Value, or undefined when a brush has no such member.
 */
function solidScriptMemberBrush(
  element: SolidScriptElement,
  member: string,
  elements: SolidScriptElements,
  leaf: SolidScriptGeometryLeaf,
): SolidScriptValue {
  if (member === 'name') return leaf.label;
  if (member === 'textures')
    return [...new Set(elements.faces(element).map(solidScriptMemberTexture))].filter((name) => name !== '');
  if (member === 'mode') return elements.modeEffective(leaf);
  if (member === 'faces') return solidScriptMemberFaceList(elements.faces(element), elements);
  if (member === 'edges') return solidScriptMemberEdgeList(elements.edges(element), elements);
  if (member === 'vertices') return solidScriptMemberVertexList(element, elements, leaf);
  if (member === 'islands')
    return solidScriptMemberIslands(element, elements).map((faces) => solidScriptMemberFaceList(faces, elements));
  if (SOLID_SCRIPT_MEMBERS_BOUNDS.some((name) => solidScriptNameKey(name) === solidScriptNameKey(member)))
    return solidScriptMemberBounds(elements.bounds([element]), member);
  return undefined;
}

/**
 * Reads a member of a face, including its neighbors and island.
 *
 * @param element Face.
 * @param member Member, folded.
 * @param elements Geometry values of the run.
 * @param leaf Solid or mesh the element is part of.
 * @returns Value, or undefined when a face has no such member.
 */
function solidScriptMemberFaceElement(
  element: SolidScriptElement,
  member: string,
  elements: SolidScriptElements,
  leaf: SolidScriptGeometryLeaf,
): SolidScriptValue {
  if (member === 'neighbors')
    return solidScriptMemberFaceList(solidScriptMemberEdgeFaces(elements.edges(element)), elements).filter(
      (face) => face !== element,
    );
  if (member === 'island') return solidScriptMemberIsland(element, elements);
  return solidScriptMemberFace(
    element,
    member,
    elements,
    () => solidScriptMemberEdgeList(elements.edges(element), elements),
    () => solidScriptMemberVertexList(element, elements, leaf),
  );
}

/**
 * Reads a member of an edge.
 *
 * @param element Edge.
 * @param member Member, folded.
 * @param elements Geometry values of the run.
 * @param leaf Solid or mesh the element is part of.
 * @returns Value, or undefined when an edge has no such member.
 */
function solidScriptMemberEdgeElement(
  element: SolidScriptElement,
  member: string,
  elements: SolidScriptElements,
  leaf: SolidScriptGeometryLeaf,
): SolidScriptValue {
  const edges = elements.edges(element);
  if (edges.length === 0) throw new Error(`${String(element)} was cut away`);
  if (member === 'faces') return solidScriptMemberFaceList(solidScriptMemberEdgeFaces(edges), elements);
  if (member === 'angle') return solidScriptMemberRound(Math.max(...edges.map(solidScriptMemberEdgeAngle)));
  if (member === 'signedangle') return solidScriptMemberRound(solidScriptMemberEdgeSigned(edges));
  if (member === 'isconvex') return solidScriptMemberEdgeSigned(edges) > SOLID_SCRIPT_MEMBER_FLAT;
  if (member === 'isboundary') return leaf.kind === 'mesh' && edges.some((edge) => edge.faces[1] === null);
  if (member === 'ismanifold')
    return solidScriptMemberFaceList(solidScriptMemberEdgeFaces(edges), elements).length === 2;
  if (member === 'isuvsplit') return edges.some(solidScriptCornerEdgeUvSplit);
  if (member === 'facecorners') return solidScriptFaceCornersAlongEdge(elements, edges);
  return solidScriptMemberEdge(edges, member);
}

/**
 * Reads a member of a vertex.
 *
 * @param element Vertex.
 * @param member Member, folded.
 * @param elements Geometry values of the run.
 * @returns Value, or undefined when a vertex has no such member.
 */
function solidScriptMemberVertexElement(
  element: SolidScriptElement,
  member: string,
  elements: SolidScriptElements,
): SolidScriptValue {
  const [vertex] = elements.vertices(element);
  if (!vertex) throw new Error(`${String(element)} was cut away`);
  if (member === 'position') return solidScriptMemberVector(vertex.position);
  if (member === 'normal') return solidScriptMemberVector(vertex.normal);
  const at = (point: THREE.Vector3): boolean => point.distanceTo(vertex.position) < 1e-6;
  const brush = elements.parent(element);
  if (member === 'faces')
    return solidScriptMemberFaceList(
      elements.faces(brush).filter((face) => face.corners.some(at)),
      elements,
    );
  if (member === 'isuvsplit') return solidScriptCornerUvSplit(elements.faces(brush), vertex.position);
  if (member === 'facecorners') return solidScriptFaceCornersAtVertex(elements, elements.faces(brush), vertex.position);
  if (member === 'edges')
    return solidScriptMemberEdgeList(
      elements.edges(brush).filter((edge) => at(edge.start) || at(edge.end)),
      elements,
    );
  return undefined;
}

/**
 * Reads a member of a face corner.
 *
 * @param element Face corner.
 * @param member Member, folded.
 * @param elements Geometry values of the run.
 * @returns Value, or undefined when a face corner has no such member.
 */
function solidScriptMemberFaceCornerElement(
  element: SolidScriptElement,
  member: string,
  elements: SolidScriptElements,
): SolidScriptValue {
  const value = solidScriptFaceCornerMember(element, member, elements);
  if (value instanceof THREE.Vector3) return solidScriptMemberVector(value);
  return typeof value === 'number' ? solidScriptMemberRound(value) : value;
}

/** Member readers of each geometry element kind. */
const SOLID_SCRIPT_MEMBER_ELEMENT_READERS: Readonly<
  Record<
    string,
    (
      element: SolidScriptElement,
      member: string,
      elements: SolidScriptElements,
      leaf: SolidScriptGeometryLeaf,
    ) => SolidScriptValue
  >
> = {
  brush: solidScriptMemberBrush,
  face: solidScriptMemberFaceElement,
  edge: solidScriptMemberEdgeElement,
  vertex: solidScriptMemberVertexElement,
  facecorner: solidScriptMemberFaceCornerElement,
};

/**
 * Reads a member of a brush, face, edge or corner.
 *
 * @param element Element.
 * @param member Member, folded.
 * @param elements Geometry values of the run.
 * @returns Value, or undefined when it has no such member.
 */
export function solidScriptMemberElement(
  element: SolidScriptElement,
  member: string,
  elements: SolidScriptElements,
): SolidScriptValue {
  if (member === 'data') return elements.data(element);
  if (element instanceof SolidScriptPathElement) return solidScriptMemberPath(element.path, member);
  if (element instanceof SolidScriptCurveValue) return solidScriptCurveMember(element.curve, member);
  if (member === 'parent' && element.kind !== 'brush') return elements.parent(element);
  const leaf = elements.leaf(element);
  const reader = SOLID_SCRIPT_MEMBER_ELEMENT_READERS[element.kind];
  if (!reader) return undefined;
  return reader(element, member, elements, leaf);
}

/**
 * Angle in degrees between the two faces meeting at an edge piece; 0 when only
 * one face uses it.
 *
 * @param edge Edge piece.
 * @returns Degrees from 0 (flat) to 180.
 */
function solidScriptMemberEdgeAngle(edge: SolidScriptEdgeFacts): number {
  const [first, second] = edge.faces;
  if (!second) return 0;
  return THREE.MathUtils.radToDeg(first.normal.angleTo(second.normal));
}

/**
 * Degrees below which the faces at an edge count as flat, neither outer nor
 * inner corner.
 */
const SOLID_SCRIPT_MEMBER_FLAT = 0.001;

/**
 * Signed angle of an edge: its Angle, positive on an outer (convex) corner such
 * as every edge of a cube, negative on an inner (concave) one; 0 when flat or
 * when one face uses it. Of an edge cut in pieces, the sharpest piece.
 *
 * @param edges Pieces of the edge.
 * @returns Degrees from -180 to 180.
 */
function solidScriptMemberEdgeSigned(edges: readonly SolidScriptEdgeFacts[]): number {
  const signed = edges.map((edge) => {
    const [first, second] = edge.faces;
    if (!second) return 0;
    const behind = second.center.clone().sub(first.center).dot(first.normal) < 0;
    return solidScriptMemberEdgeAngle(edge) * (behind ? 1 : -1);
  });
  return signed.reduce((sharpest, angle) => (Math.abs(angle) > Math.abs(sharpest) ? angle : sharpest), 0);
}

/**
 * Texture the face will be painted with: the last Texture Faces on its plane
 * wins over its object's Texture; empty means the generator's texture. The
 * plane test matches the one used when the output paints faces.
 *
 * @param face Face to read.
 * @returns Library texture name, or empty for the generator's texture.
 */
function solidScriptMemberTexture(face: SolidScriptFaceFacts): string {
  return solidScriptFaceTextureOwn(face.leaf.faceTextures ?? [], face.normal, face.center) ?? face.leaf.texture ?? '';
}

/**
 * Splits the faces of a brush or mesh into islands: groups joined through
 * shared edges, in the order their first face was built.
 *
 * @param element Brush or mesh.
 * @param elements Geometry values of the run.
 * @returns Faces of each island.
 */
function solidScriptMemberIslands(
  element: SolidScriptElement,
  elements: SolidScriptElements,
): SolidScriptFaceFacts[][] {
  return solidScriptFaceIslands(elements.faces(element), elements.edges(element), () => true);
}

/**
 * Finds which island of its object a face is in: the number of that island in
 * [Object.Islands], from 0.
 *
 * @param element Face element.
 * @param elements Geometry values of the run.
 * @returns Island number.
 */
function solidScriptMemberIsland(element: SolidScriptElement, elements: SolidScriptElements): number {
  const first = elements.faces(element)[0];
  if (!first) throw new Error(`${String(element)} was cut away`);
  const islands = solidScriptMemberIslands(elements.brush(first.leaf), elements);
  return islands.findIndex((island) => island.some((face) => face.index === first.index));
}

/** What every face member reads from: the face's pieces and its run. */
interface SolidScriptMemberFaceRead {
  /** Pieces of the face, at least one. */
  pieces: readonly SolidScriptFaceFacts[];
  /** First piece. */
  first: SolidScriptFaceFacts;
  /** Area of all pieces. */
  area: number;
  /** Geometry values of the run. */
  elements: SolidScriptElements;
  /** Lists the face's edges. */
  edgeList: () => SolidScriptValue[];
  /** Lists the face's vertices. */
  vertexList: () => SolidScriptValue[];
}

/**
 * Reads the area-weighted center of a face's pieces.
 *
 * @param read Face pieces and area.
 * @returns Vector.
 */
function solidScriptMemberFaceCenter(read: SolidScriptMemberFaceRead): SolidScriptValue {
  const center = new THREE.Vector3();
  for (const face of read.pieces)
    center.addScaledVector(face.center, read.area > 0 ? face.area / read.area : 1 / read.pieces.length);
  return solidScriptMemberVector(center);
}

/** Readers of face members, by folded member name. */
const SOLID_SCRIPT_MEMBER_FACE_READERS: Readonly<
  Record<string, (read: SolidScriptMemberFaceRead) => SolidScriptValue>
> = {
  texture: (read) => solidScriptMemberTexture(read.first),
  center: solidScriptMemberFaceCenter,
  normal: (read) => solidScriptMemberVector(read.first.normal),
  area: (read) => solidScriptMemberRound(read.area),
  width: (read) => solidScriptMemberRound(solidScriptMemberFaceSpan(read.pieces, read.first.across, read.first.width)),
  height: (read) => solidScriptMemberRound(solidScriptMemberFaceSpan(read.pieces, read.first.up, read.first.height)),
  tag: (read) => read.first.tags.at(-1) ?? '',
  tags: (read) => [...new Set(read.pieces.flatMap((face) => face.tags))],
  edges: (read) => read.edgeList(),
  vertices: (read) => read.vertexList(),
  angles: (read) => solidScriptCornerAngles(read.first).map(solidScriptMemberRound),
  isplanar: (read) => solidScriptCornerPlanar(read.pieces),
  warp: (read) => solidScriptMemberRound(solidScriptCornerWarp(read.pieces)),
  facecorners: (read) => solidScriptFaceCornersOfFace(read.elements, read.first),
  uvs: (read) =>
    solidScriptFaceCornerUvs(read.first).map(([u, v]) => [solidScriptMemberRound(u), solidScriptMemberRound(v), 0]),
};

/**
 * Reads a member of a face.
 *
 * @param element Face.
 * @param member Member, folded.
 * @param elements Geometry values of the run.
 * @param edgeList Lists the face's edges.
 * @param vertexList Lists the face's vertices.
 * @returns Value, or undefined when a face has no such member.
 */
function solidScriptMemberFace(
  element: SolidScriptElement,
  member: string,
  elements: SolidScriptElements,
  edgeList: () => SolidScriptValue[],
  vertexList: () => SolidScriptValue[],
): SolidScriptValue {
  const pieces = elements.faces(element);
  if (pieces.length === 0) throw new Error(`${String(element)} was cut away`);
  const reader = SOLID_SCRIPT_MEMBER_FACE_READERS[member];
  if (!reader) return undefined;
  const area = pieces.reduce((sum, face) => sum + face.area, 0);
  return reader({ pieces, first: pieces[0]!, area, elements, edgeList, vertexList });
}

/**
 * Reads an edge member from kept facts: one piece uses them as they are;
 * several colinear pieces use the ends of the whole line.
 *
 * @param edges Matching pieces, at least one.
 * @param member Start, End, Center, Length or Direction, folded.
 * @returns Value, or undefined when edges have no such member.
 */
function solidScriptMemberEdge(edges: readonly SolidScriptEdgeFacts[], member: string): SolidScriptValue {
  if (edges.length === 1) return solidScriptMemberEdgeFact(edges[0]!, member);
  const first = edges[0]!;
  const ends = edges.flatMap((edge) => [edge.start, edge.end]);
  const along = ends.map((point) => point.dot(first.direction));
  const start = ends[along.indexOf(Math.min(...along))]!;
  const end = ends[along.indexOf(Math.max(...along))]!;
  return solidScriptMemberEdgeSpan(member, start, end, first.direction);
}

/**
 * Reads an edge member from one kept piece.
 *
 * @param edge Piece.
 * @param member Member, folded.
 * @returns Value, or undefined when edges have no such member.
 */
function solidScriptMemberEdgeFact(edge: SolidScriptEdgeFacts, member: string): SolidScriptValue {
  return solidScriptMemberEdgeSpan(member, edge.start, edge.end, edge.direction, edge.center, edge.length);
}

/**
 * Writes a start, end, center, length or direction value.
 *
 * @param member Member, folded.
 * @param start Start point.
 * @param end End point.
 * @param direction Unit direction from start to end.
 * @param center Midpoint, when already known.
 * @param length Length, when already known.
 * @returns Value, or undefined when edges have no such member.
 */
function solidScriptMemberEdgeSpan(
  member: string,
  start: THREE.Vector3,
  end: THREE.Vector3,
  direction: THREE.Vector3,
  center?: THREE.Vector3,
  length?: number,
): SolidScriptValue {
  switch (member) {
    case 'start':
      return solidScriptMemberVector(start);
    case 'end':
      return solidScriptMemberVector(end);
    case 'center':
      return solidScriptMemberVector(center ?? start.clone().add(end).multiplyScalar(0.5));
    case 'length':
      return solidScriptMemberRound(length ?? start.distanceTo(end));
    case 'direction':
      return solidScriptMemberVector(direction);
    default:
      return undefined;
  }
}

/**
 * Width or height of a face: the kept size of a single piece, or the span of
 * every piece along that axis.
 *
 * @param pieces Face pieces, at least one.
 * @param axis Across or up of the first piece.
 * @param kept Width or height of the first piece.
 * @returns Size.
 */
function solidScriptMemberFaceSpan(pieces: readonly SolidScriptFaceFacts[], axis: THREE.Vector3, kept: number): number {
  if (pieces.length === 1) return kept;
  const along = pieces.flatMap((face) => face.corners.map((corner) => corner.dot(axis)));
  return Math.max(...along) - Math.min(...along);
}
