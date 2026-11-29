import * as THREE from 'three';
import { SolidScriptCommand, type SolidScriptCommandParameter } from './solid_script_command.js';
import {
  solidScriptListingOf,
  solidScriptListingOptions,
  type SolidScriptListingWrite,
} from './solid_script_command_listing.js';
import { solidScriptParameterOfWhere } from './solid_script_command_of_where.js';
import {
  solidScriptParameter,
  solidScriptParameterOf,
  solidScriptParameterOptional,
  solidScriptParameterWords,
} from './solid_script_command_parameters.js';
import { solidScriptFaceGroups, solidScriptFaceTargets } from './solid_script_face_of.js';
import {
  solidScriptUvsSize,
  solidScriptUvsWriteCorners,
  solidScriptUvsWriteLeaf,
} from './solid_script_commands_uvs.js';
import { solidScriptUvsVector } from './solid_script_uvs_read.js';
import type { SolidScriptBlockRun } from '@/solid_script/language/solid_script_machine_types.js';
import type { SolidScriptFaceFacts, SolidScriptGeometryLeaf } from '@/solid_script/language/solid_script_geometry.js';
import { solidScriptValueText, solidScriptValueTruthy } from '@/solid_script/language/solid_script_value.js';
import { solidScriptLeafCenter } from '@/solid_script/language/solid_script_uvs.js';
import {
  TEXTURE_UV_PROJECT_FRONT,
  TEXTURE_UV_PROJECT_OVERHEAD,
  TEXTURE_UV_PROJECT_SIDE,
  textureUvProjectAxis,
  textureUvProjectView,
} from '@/texture/uv_project/texture_uv_project_view.js';
import { textureUvProjectPlanar } from '@/texture/uv_project/texture_uv_project_planar.js';
import {
  textureUvProjectCylinderPoint,
  textureUvProjectFitMapped,
  textureUvProjectSpherePoint,
} from '@/texture/uv_project/texture_uv_project_radial.js';
import { textureUvProjectPeriod, textureUvProjectSeamCorners } from '@/texture/uv_project/texture_uv_project_seam.js';
import type { SurfaceUvMatrix } from '@/texture/uv_matrix/surface_uv_matrix.js';
import {
  solidScriptUvWrapMatrix,
  solidScriptUvWrapSpace,
  solidScriptUvWrapSurfaces,
  solidScriptUvWrapWhole,
  type SolidScriptUvWrapSpace,
} from './solid_script_uv_wrap.js';

/** The shape a Project UVs block projects from. */
type SolidScriptUvProjection = 'Box' | 'Planar' | 'Cylinder' | 'Sphere';

/** What one Project UVs block differs in. */
interface SolidScriptUvProjectSpec {
  readonly id: string;
  readonly label: string;
  readonly projection: SolidScriptUvProjection;
  readonly description: string;
  readonly manual: string;
  readonly stops: readonly string[];
  readonly fields: readonly SolidScriptCommandParameter[];
}

/** Size, which every projection takes. */
export const SOLID_SCRIPT_UV_PROJECT_SIZE = solidScriptParameter(
  'size',
  'Size',
  'number',
  '1',
  'Metres covered by one texture repeat, such as 1.',
);

/** Space, for the Box and Planar projections. Global is the default. */
const SOLID_SCRIPT_UV_PROJECT_SPACE = solidScriptParameterWords(
  'space',
  'Space',
  'text',
  'Global',
  'Global, the default, stays fixed to the script origin. Local follows the object, from its center. Type Global or Local, such as Local on a swinging door.',
  [
    { word: 'Global', detail: 'Stays fixed to the script origin', oldNames: ['World'] },
    { word: 'Local', detail: 'Follows the object, from its center' },
  ],
);

/** From, the plane of a Planar projection. */
const SOLID_SCRIPT_UV_PROJECT_FROM = solidScriptParameterWords(
  'from',
  'From',
  'text',
  'Face',
  'The plane to project from. Type one word, such as Overhead, or a face such as [Front].',
  [
    { word: 'Face', detail: "Each face's own plane" },
    { word: 'Overhead', detail: 'From above, along X and Z, such as looking down on a floor' },
    { word: 'Front', detail: 'From the front, along X and Y, such as looking at a wall' },
    { word: 'Side', detail: 'From the side, along Z and Y, such as looking from the right' },
  ],
);

/** Origin, the point a Planar projection starts its texture from. */
const SOLID_SCRIPT_UV_PROJECT_ORIGIN = solidScriptParameterOptional(
  'origin',
  'Origin',
  'vector3',
  'The point the texture starts from, such as 0, 0, 0; left off uses Space.',
);

/** Axis and Center, for the Cylinder and Sphere projections. */
const SOLID_SCRIPT_UV_PROJECT_RADIAL: readonly SolidScriptCommandParameter[] = [
  solidScriptParameter('axis', 'Axis', 'vector3', '0, 1, 0', 'The axis, such as 0, 1, 0 for upright.'),
  solidScriptParameterOptional(
    'center',
    'Center',
    'vector3',
    "A point on the axis, or the sphere center, such as 0, 0, 0; left off uses the object's center.",
  ),
];

/** Stretch, for the Cylinder projection. */
const SOLID_SCRIPT_UV_PROJECT_STRETCH = solidScriptParameter(
  'stretch',
  'Stretch',
  'boolean',
  'No',
  'Yes: the texture goes once around and once from the bottom to the top of each solid, such as one picture on a column. No: it repeats in whole tiles. Type Yes or No.',
);

/** Farthest apart two solids' centers may lie across the axis to wrap as one. */
const SOLID_SCRIPT_UVS_SAME_LINE = 1e-4;

/** The stops every projection shares. */
const SOLID_SCRIPT_UV_PROJECT_STOPS = ['No faces.', 'A Size of 0 or less.'];

/** Text the manuals share about Of and what stays what. */
export const SOLID_SCRIPT_UV_PROJECT_OF =
  'Of gives the faces, or solids for all their faces; empty uses [$Selected.Faces]. Solids stay solids; meshes stay meshes.';

/** Text the Box and Planar manuals share about Space. */
const SOLID_SCRIPT_UV_PROJECT_SPACE_TEXT =
  "Space is Global (from the script origin, along the world axes, the default) or Local (from the object's center, so a move keeps the mapping).";

/** Text the Cylinder and Sphere manuals share about Axis and Center. */
const SOLID_SCRIPT_UV_PROJECT_RADIAL_TEXT =
  'The texture goes around in whole repeats, so the seam closes, with square tiles at the widest ring. Center is a point on Axis; empty wraps each object around the middle of its corners, and solids stacked on one axis wrap as one. A mesh face gets exact corner coordinates.';

/**
 * Lists the fields of a Project UVs block: Size, its own fields, then Where and
 * Of.
 *
 * @param spec What the block differs in.
 * @returns Fields.
 */
function solidScriptUvProjectParameters(spec: SolidScriptUvProjectSpec): SolidScriptCommandParameter[] {
  return [
    SOLID_SCRIPT_UV_PROJECT_SIZE,
    ...spec.fields,
    solidScriptParameterOfWhere('Face', '[$Face.Normal.Y] > 0.9'),
    solidScriptParameterOf('faces or objects', '$Selected.Faces'),
  ];
}

/**
 * Lists a Project UVs line: its label and Size, Space when it is not Global,
 * then Where and Of.
 *
 * @param label Block label, such as Project Box UVs.
 * @returns Listing writer.
 */
function solidScriptUvProjectListing(label: string): SolidScriptListingWrite {
  return (read) => [
    label,
    ' Size ',
    read.value('size'),
    ...solidScriptListingOptions([read.changed('space') && ['Space ', read.value('space')]]),
    ...solidScriptListingOf(read),
  ];
}

/**
 * Builds one Project UVs block: Size, its own fields, then Where and Of.
 *
 * @param spec What the block differs in.
 * @returns Command.
 */
function solidScriptUvProjectCommand(spec: SolidScriptUvProjectSpec): SolidScriptCommand {
  return new SolidScriptCommand({
    id: spec.id,
    edits: true,
    label: spec.label,
    category: 'UVs',
    description: spec.description,
    synonyms: ['project uvs', 'uv projection', 'texture mapping'],
    manual: spec.manual,
    stops: [...SOLID_SCRIPT_UV_PROJECT_STOPS, ...spec.stops],
    parameters: solidScriptUvProjectParameters(spec),
    listing: solidScriptUvProjectListing(spec.label),
    execute: (run) => {
      solidScriptUvsProject(run, solidScriptFaceTargets(run, spec.label), spec.projection, spec.label);
      return [];
    },
  });
}

/**
 * Commands that project texture coordinates from a box, plane, cylinder or
 * sphere.
 */
export const SOLID_SCRIPT_COMMANDS_UV_PROJECT: readonly SolidScriptCommand[] = [
  solidScriptUvProjectCommand({
    id: 'project_box_uvs',
    label: 'Project Box UVs',
    projection: 'Box',
    description: 'Give each face texture coordinates from the side of a box it faces most',
    manual: `Gives each face texture coordinates projected from the Overhead, Front or Side view it faces most. Size is metres of one texture repeat. ${SOLID_SCRIPT_UV_PROJECT_SPACE_TEXT} ${SOLID_SCRIPT_UV_PROJECT_OF} Example: Cube, Select Faces, Project Box UVs Size 1 wraps each side from the way it faces.`,
    stops: ['A Space other than Global or Local.'],
    fields: [SOLID_SCRIPT_UV_PROJECT_SPACE],
  }),
  solidScriptUvProjectCommand({
    id: 'project_planar_uvs',
    label: 'Project Planar UVs',
    projection: 'Planar',
    description: 'Give faces texture coordinates from one plane',
    manual: `Gives faces texture coordinates projected from one plane: From is Face (each face's own plane), Overhead, Front or Side. Size is metres of one texture repeat. ${SOLID_SCRIPT_UV_PROJECT_SPACE_TEXT} Origin is a point the texture starts from; left off, Space decides. ${SOLID_SCRIPT_UV_PROJECT_OF} Example: Cube, Select Faces, Project Planar UVs Size 2 From Overhead maps a floor tile from above.`,
    stops: ['A Space other than Global or Local.', 'A From other than Face, Overhead, Front or Side.'],
    fields: [SOLID_SCRIPT_UV_PROJECT_SPACE, SOLID_SCRIPT_UV_PROJECT_FROM, SOLID_SCRIPT_UV_PROJECT_ORIGIN],
  }),
  solidScriptUvProjectCommand({
    id: 'project_cylinder_uvs',
    label: 'Project Cylinder UVs',
    projection: 'Cylinder',
    description: 'Wrap a texture around an axis and up the surface',
    manual: `Gives faces texture coordinates wrapped around Axis and up the surface from the bottom, the way the built-in round generators wrap theirs; flat ends get a mapping centred on the axis. Size is about the metres of one texture repeat. ${SOLID_SCRIPT_UV_PROJECT_RADIAL_TEXT} Stretch Yes lays the texture once around and once from the bottom to the top of each solid instead, whatever its size; meshes keep whole repeats. ${SOLID_SCRIPT_UV_PROJECT_OF} Example: Cylinder, Select Faces, Project Cylinder UVs Size 1 wraps bark around a trunk.`,
    stops: ['An Axis of 0, 0, 0.', 'A Stretch other than Yes or No.'],
    fields: [...SOLID_SCRIPT_UV_PROJECT_RADIAL, SOLID_SCRIPT_UV_PROJECT_STRETCH],
  }),
  solidScriptUvProjectCommand({
    id: 'project_sphere_uvs',
    label: 'Project Sphere UVs',
    projection: 'Sphere',
    description: 'Give faces texture coordinates around a center, from the +axis pole',
    manual: `Gives faces texture coordinates around a center, from the pole at the + end of Axis. Size is about the metres of one texture repeat. ${SOLID_SCRIPT_UV_PROJECT_RADIAL_TEXT} ${SOLID_SCRIPT_UV_PROJECT_OF} Example: Sphere, Select Faces, Project Sphere UVs Size 1 maps a globe.`,
    stops: ['An Axis of 0, 0, 0.'],
    fields: SOLID_SCRIPT_UV_PROJECT_RADIAL,
  }),
];

/**
 * Projects the given faces and writes the mapping onto each leaf.
 *
 * @param run Running line.
 * @param faces Faces to project.
 * @param projection Shape to project from.
 * @param label Command, for messages.
 */
function solidScriptUvsProject(
  run: SolidScriptBlockRun,
  faces: readonly SolidScriptFaceFacts[],
  projection: SolidScriptUvProjection,
  label: string,
): void {
  const size = solidScriptUvsSize(run, label);
  if (projection === 'Cylinder' || projection === 'Sphere') {
    solidScriptUvsRadial(run, faces, projection, size);
    return;
  }
  for (const [leaf, group] of solidScriptFaceGroups(faces, (face) => face.leaf)) {
    const origin = solidScriptUvsOrigin(run, leaf, projection);
    solidScriptUvsWriteLeaf(run, leaf, group, (face) => solidScriptUvsProjectFace(run, face, projection, size, origin));
  }
}

/**
 * Wraps faces around Axis, each run of solids stacked on one axis as one round
 * shape, in whole repeats so the seam closes.
 *
 * @param run Running line.
 * @param faces Faces to project.
 * @param projection Cylinder or Sphere.
 * @param size Metres per repeat.
 */
function solidScriptUvsRadial(
  run: SolidScriptBlockRun,
  faces: readonly SolidScriptFaceFacts[],
  projection: SolidScriptUvProjection,
  size: number,
): void {
  const { axis, center } = solidScriptUvsAxisOf(run);
  const stretch = projection === 'Cylinder' && solidScriptValueTruthy(run.value('stretch'));
  for (const stack of solidScriptUvsStacks(faces, axis, center)) {
    const space = solidScriptUvWrapSpace(
      [...stack.groups.keys()],
      solidScriptUvWrapMatrix(axis, stack.center, size),
      stretch,
    );
    for (const [leaf, group] of stack.groups)
      solidScriptUvsRadialLeaf(run, leaf, group, { projection, axis, center: stack.center, size, space });
  }
}

/**
 * Reads Axis, as a unit vector, and Center, or null when it is left off.
 *
 * @param run Running line.
 * @returns Axis and center.
 */
function solidScriptUvsAxisOf(run: SolidScriptBlockRun): { axis: THREE.Vector3; center: THREE.Vector3 | null } {
  const axis = solidScriptUvsVector(run, 'axis', [0, 1, 0], 'Axis');
  if (axis.lengthSq() <= 1e-16) throw new Error('Axis must not be a zero vector');
  const given = solidScriptValueText(run.value('center')).trim();
  const center = given === '' ? null : solidScriptUvsVector(run, 'center', [0, 0, 0], 'Center');
  return { axis: axis.normalize(), center };
}

/** One round object: its faces by solid and the point its axis runs through. */
interface SolidScriptUvsStack {
  center: THREE.Vector3;
  groups: Map<SolidScriptGeometryLeaf, SolidScriptFaceFacts[]>;
}

/**
 * Sorts faces into round objects: all of them around Center when it is given,
 * else the solids whose centers lie on one line along Axis.
 *
 * @param faces Faces to project.
 * @param axis Unit axis.
 * @param center Center as given, or null.
 * @returns Round objects.
 */
function solidScriptUvsStacks(
  faces: readonly SolidScriptFaceFacts[],
  axis: THREE.Vector3,
  center: THREE.Vector3 | null,
): SolidScriptUvsStack[] {
  const stacks: SolidScriptUvsStack[] = [];
  for (const [leaf, group] of solidScriptFaceGroups(faces, (face) => face.leaf)) {
    const own = center ?? solidScriptUvsMiddle(leaf);
    const found = stacks.find((stack) => solidScriptUvsSameLine(stack.center, own, axis));
    if (found) found.groups.set(leaf, group);
    else stacks.push({ center: own, groups: new Map([[leaf, group]]) });
  }
  return stacks;
}

/**
 * Average of a shape's corners, which lies on the axis of a ring of evenly
 * spread corners even when the ring has an odd number of them.
 *
 * @param leaf Solid or mesh.
 * @returns Middle in script space.
 */
function solidScriptUvsMiddle(leaf: SolidScriptGeometryLeaf): THREE.Vector3 {
  const sum = leaf.points.reduce((total, point) => total.add(point), new THREE.Vector3());
  return sum.divideScalar(Math.max(1, leaf.points.length));
}

/**
 * Tells whether two points lie on one line along an axis.
 *
 * @param left First point.
 * @param right Second point.
 * @param axis Unit axis.
 * @returns True when they do.
 */
function solidScriptUvsSameLine(left: THREE.Vector3, right: THREE.Vector3, axis: THREE.Vector3): boolean {
  const offset = right.clone().sub(left);
  return offset.addScaledVector(axis, -offset.dot(axis)).length() <= SOLID_SCRIPT_UVS_SAME_LINE;
}

/** What wrapping one solid or mesh around an axis needs. */
interface SolidScriptUvsRadialSpec {
  projection: SolidScriptUvProjection;
  axis: THREE.Vector3;
  center: THREE.Vector3;
  size: number;
  space: SolidScriptUvWrapSpace;
}

/**
 * Wraps the faces of one solid or mesh: a solid around a cylinder follows the
 * built-in round generators face for face; every other face gets each corner
 * placed on its own, in whole repeats.
 *
 * @param run Running line.
 * @param leaf Solid or mesh.
 * @param group Its faces.
 * @param spec Axis, center, size and wrap space.
 */
function solidScriptUvsRadialLeaf(
  run: SolidScriptBlockRun,
  leaf: SolidScriptGeometryLeaf,
  group: readonly SolidScriptFaceFacts[],
  spec: SolidScriptUvsRadialSpec,
): void {
  const mapped = solidScriptUvsRadialMapped(group, spec);
  if (leaf.kind === 'mesh') {
    solidScriptUvsWriteCorners(run, leaf, mapped);
    return;
  }
  const wrapped = spec.projection === 'Cylinder' ? solidScriptUvWrapSurfaces(leaf, spec.space) : () => null;
  solidScriptUvsWriteLeaf(run, leaf, group, (face) =>
    solidScriptUvsRadialMatrix(face, mapped, wrapped, spec.projection),
  );
}

/**
 * Projects every corner of some faces and unwraps each face across the wrap.
 *
 * @param faces Faces.
 * @param spec Axis, center, size and wrap space.
 * @returns Faces with their corner UVs.
 */
function solidScriptUvsRadialMapped(
  faces: readonly SolidScriptFaceFacts[],
  spec: SolidScriptUvsRadialSpec,
): { face: SolidScriptFaceFacts; uvs: [number, number][] }[] {
  const whole = solidScriptUvWrapWhole(spec.space, spec.size);
  const project = solidScriptUvsRadialPoint(spec, whole.size, whole.radius);
  const period = textureUvProjectPeriod(whole.size, whole.radius);
  return faces.map((face) => ({
    face,
    uvs: textureUvProjectSeamCorners(face.corners, project, period, spec.axis, spec.center),
  }));
}

/**
 * The built-in wrap of a solid face, or a planar fit of its unwrapped corners.
 *
 * @param face Face facts.
 * @param mapped Faces with their unwrapped corner UVs.
 * @param wrapped Built-in wrap of one face, or null.
 * @param projection Cylinder or Sphere, for messages.
 * @returns Matrix.
 */
function solidScriptUvsRadialMatrix(
  face: SolidScriptFaceFacts,
  mapped: readonly { face: SolidScriptFaceFacts; uvs: [number, number][] }[],
  wrapped: (face: SolidScriptFaceFacts) => SurfaceUvMatrix | null,
  projection: SolidScriptUvProjection,
): SurfaceUvMatrix {
  const fromWrap = wrapped(face);
  if (fromWrap) return fromWrap;
  const item = mapped.find((entry) => entry.face === face);
  const fitted = item ? textureUvProjectFitMapped(face.corners, item.uvs) : null;
  if (!fitted) throw new Error(`${projection} UVs need a face with at least three corners`);
  return fitted;
}

/**
 * Places one point around the axis, as a cylinder or a sphere.
 *
 * @param spec Axis, center and projection.
 * @param size Metres of one whole repeat.
 * @param radius Radius the repeats are measured at.
 * @returns Projector.
 */
function solidScriptUvsRadialPoint(
  spec: SolidScriptUvsRadialSpec,
  size: number,
  radius: number,
): (point: THREE.Vector3) => [number, number] {
  return spec.projection === 'Sphere'
    ? (point: THREE.Vector3) => textureUvProjectSpherePoint(point, spec.axis, spec.center, size, radius)
    : (point: THREE.Vector3) => textureUvProjectCylinderPoint(point, spec.axis, spec.center, size, radius);
}

/**
 * Tells whether a Box or Planar Space follows the object. Empty and Global (and
 * World, the old name) use the script origin.
 *
 * @param run Running line.
 * @returns True for Local.
 */
function solidScriptUvsSpaceLocal(run: SolidScriptBlockRun): boolean {
  const space = solidScriptValueText(run.value('space')).trim();
  const folded = space.toLowerCase();
  if (folded === 'local') return true;
  if (folded === '' || folded === 'global' || folded === 'world') return false;
  throw new Error(`Space must be Global or Local, not ${space}`);
}

/**
 * Chooses the origin of a Box or Planar mapping: the Origin a Planar one gives,
 * else the script origin for Global (or World, the old name) or the object's
 * center for Local.
 *
 * @param run Running line.
 * @param leaf Solid or mesh.
 * @param projection Shape to project from; Planar may give its own Origin.
 * @returns Origin in script space.
 */
function solidScriptUvsOrigin(
  run: SolidScriptBlockRun,
  leaf: SolidScriptGeometryLeaf,
  projection: SolidScriptUvProjection,
): THREE.Vector3 {
  if (projection === 'Planar' && solidScriptValueText(run.value('origin')).trim() !== '')
    return solidScriptUvsVector(run, 'origin', [0, 0, 0], 'Origin');
  return solidScriptUvsSpaceLocal(run) ? solidScriptLeafCenter(leaf) : new THREE.Vector3();
}

/**
 * Builds the UV matrix of one face.
 *
 * @param run Running line.
 * @param face Face facts.
 * @param projection Shape to project from.
 * @param size Metres per repeat.
 * @param origin Projection origin.
 * @returns Matrix.
 */
function solidScriptUvsProjectFace(
  run: SolidScriptBlockRun,
  face: SolidScriptFaceFacts,
  projection: SolidScriptUvProjection,
  size: number,
  origin: THREE.Vector3,
): SurfaceUvMatrix {
  if (projection === 'Box') return textureUvProjectAxis(face.normal, size, origin);
  return solidScriptUvsPlanar(run, face, size, origin);
}

/**
 * Builds a Planar mapping from From and the face.
 *
 * @param run Running line.
 * @param face Face facts.
 * @param size Metres per repeat.
 * @param origin Projection origin.
 * @returns Matrix.
 */
function solidScriptUvsPlanar(
  run: SolidScriptBlockRun,
  face: SolidScriptFaceFacts,
  size: number,
  origin: THREE.Vector3,
): SurfaceUvMatrix {
  const from = solidScriptValueText(run.value('from')).trim();
  const folded = from.toLowerCase();
  if (folded === 'face') return textureUvProjectPlanar(face.normal, size, origin);
  if (folded === 'overhead') return textureUvProjectView(TEXTURE_UV_PROJECT_OVERHEAD, size, origin);
  if (folded === 'front') return textureUvProjectView(TEXTURE_UV_PROJECT_FRONT, size, origin);
  if (folded === 'side') return textureUvProjectView(TEXTURE_UV_PROJECT_SIDE, size, origin);
  throw new Error(`From must be Face, Overhead, Front or Side, not ${from}`);
}
