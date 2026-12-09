import { solidScriptParameterEach } from './solid_script_command_each.js';
import { solidScriptListingOf } from './solid_script_command_listing.js';
import { solidScriptParameterOfWhere } from './solid_script_command_of_where.js';
import * as THREE from 'three';
import { SolidScriptCommand, type SolidScriptCommandParameter } from './solid_script_command.js';
import {
  solidScriptListingOptions,
  type SolidScriptListingPiece,
  type SolidScriptListingValues,
} from './solid_script_command_listing.js';
import {
  solidScriptParameter,
  solidScriptParameterInto,
  solidScriptParameterOf,
} from './solid_script_command_parameters.js';
import {
  SOLID_SCRIPT_ARRAY_COUNT_MAX,
  solidScriptArrayAlong,
  solidScriptArrayMatrices,
  type SolidScriptArrayAlong,
  type SolidScriptArrayLayout,
  type SolidScriptArrayShape,
} from '@/solid_script/language/solid_script_array.js';
import type { SolidScriptShape } from '@/solid_script/language/solid_script_shape.js';
import type { SolidScriptBlockRun } from '@/solid_script/language/solid_script_machine_types.js';
import { solidScriptShapeClone } from '@/solid_script/language/solid_script_shape_clone.js';
import { solidScriptShapeTransform } from '@/solid_script/language/solid_script_reshape.js';
import type { SolidScriptGeometryLeaf } from '@/solid_script/language/solid_script_geometry.js';
import { solidScriptFaceWrite } from './solid_script_face_of.js';
import {
  solidScriptTransformPicked,
  solidScriptTransformWorld,
} from '@/solid_script/language/solid_script_transform_apply.js';
import { SolidScriptPathElement } from '@/solid_script/language/solid_script_value.js';

/**
 * Reads the Path of Along Path: a drawn Path with its tilts, or a list of
 * points.
 *
 * @param run Running line.
 * @returns Points, whether the Path is closed, and the tilt of each point, none
 *   when the Path has no tilt.
 */
function solidScriptArrayPathOf(run: SolidScriptBlockRun): SolidScriptArrayAlong {
  const given = run.values('path');
  const drawn = given.length === 1 && given[0] instanceof SolidScriptPathElement ? given[0] : undefined;
  if (drawn) return solidScriptArrayAlong(drawn.path);
  return { path: run.value('path') as number[][], closed: false, tilts: [] };
}

/**
 * Finds the centre of an object's box in the line's own space.
 *
 * @param run Running line.
 * @param leaf Object.
 * @returns Centre.
 */
function solidScriptArrayOrigin(run: SolidScriptBlockRun, leaf: SolidScriptGeometryLeaf): THREE.Vector3 {
  const points = run.leafLatest(leaf).points;
  if (points.length === 0) return new THREE.Vector3();
  const center = new THREE.Box3().setFromPoints([...points]).getCenter(new THREE.Vector3());
  return center.applyMatrix4(run.matrix().clone().invert());
}

/**
 * Reads the layout of an Array line from its fields.
 *
 * @param run Running line.
 * @param shape How the block lays the copies out.
 * @param count Number of copies, including the original.
 * @param origin Centre of the object copied, in the line's own space.
 * @returns Layout.
 */
function solidScriptArrayLayoutOf(
  run: SolidScriptBlockRun,
  shape: SolidScriptArrayShape,
  count: number,
  origin: THREE.Vector3,
): SolidScriptArrayLayout {
  const fields = run.fields();
  if (count < 1 || count > SOLID_SCRIPT_ARRAY_COUNT_MAX)
    throw new Error(`Count must be 1 to ${SOLID_SCRIPT_ARRAY_COUNT_MAX}, not ${count}`);
  const vector = (key: string): THREE.Vector3 => new THREE.Vector3(...fields.vector(key, [0, 0, 0]));
  const along = shape === 'Along Path' ? solidScriptArrayPathOf(run) : { path: [], closed: false, tilts: [] };
  return {
    count,
    shape,
    offset: shape === 'Line' ? vector('offset') : new THREE.Vector3(),
    axis: shape === 'Circle' ? vector('axis') : new THREE.Vector3(0, 1, 0),
    center: shape === 'Circle' ? vector('center') : new THREE.Vector3(),
    angle: shape === 'Circle' ? fields.number('angle', 360) : 0,
    origin,
    ...along,
    align: shape === 'Along Path' && fields.flag('align'),
  };
}

/** Copies an Array line made, and the originals it moved, such as onto a Path. */
interface SolidScriptArrayMade {
  /** Extra copies with their copy numbers. */
  copies: { copy: SolidScriptGeometryLeaf; number: number }[];
  /** Originals the line moved. */
  moved: SolidScriptGeometryLeaf[];
}

/**
 * Makes the copies of each object of an Array line, Count of them by the
 * object's own Count.
 *
 * @param run Running line.
 * @param leaves Objects picked.
 * @param shape How the block lays the copies out.
 * @returns Copies with their copy numbers, and the originals moved.
 */
function solidScriptArrayNumbered(
  run: SolidScriptBlockRun,
  leaves: readonly SolidScriptGeometryLeaf[],
  shape: SolidScriptArrayShape,
): SolidScriptArrayMade {
  const made: SolidScriptArrayMade = { copies: [], moved: [] };
  leaves.forEach((leaf, index) => {
    const count = run.valueWith('count', { $Object: run.elements.brush(leaf), $Index: index, $Count: leaves.length });
    if (typeof count !== 'number') throw new Error('Count needs a number, such as 3');
    const layout = solidScriptArrayLayoutOf(run, shape, Math.round(count), solidScriptArrayOrigin(run, leaf));
    const [first, ...rest] = solidScriptArrayMatrices(layout);
    made.copies.push(...solidScriptArrayCopies(run, leaf, rest));
    if (first && shape === 'Along Path') {
      solidScriptArrayMoveOriginal(run, leaf, first);
      made.moved.push(leaf);
    }
  });
  return made;
}

/**
 * Makes the copies of an Array line and adds them as built by it; every
 * original and copy gets its copy number under .Data.Copy. Into lists the
 * originals the line moved, then the copies.
 *
 * @param run Running line.
 * @param shape How the block lays the copies out.
 * @returns The copies placed in the result.
 */
function solidScriptArrayRun(run: SolidScriptBlockRun, shape: SolidScriptArrayShape): SolidScriptShape[] {
  const picked = solidScriptTransformPicked(run, 'Array');
  if (picked.kind !== 'leaves') throw new Error('Array copies objects, not points or paths');
  const made = solidScriptArrayNumbered(run, picked.leaves, shape);
  const adopted = run.adopted(made.copies.map(({ copy }) => copy));
  const kept = made.copies.filter(({ copy }) => adopted.includes(copy));
  for (const leaf of picked.leaves) solidScriptArrayNumber(run, run.leafLatest(leaf), 0);
  for (const { copy, number } of kept) solidScriptArrayNumber(run, copy, number);
  const listed = [...made.moved.map((leaf) => run.leafLatest(leaf)), ...kept.map(({ copy }) => copy)];
  solidScriptFaceWrite(
    run,
    'into',
    listed.map((leaf) => run.elements.brush(leaf)),
  );
  return adopted;
}

/**
 * Makes the extra copies of one object, numbered from 1.
 *
 * @param run Running line.
 * @param leaf Object to copy.
 * @param matrices Where each copy goes, in the line's own space.
 * @returns Extra copies with their numbers.
 */
function solidScriptArrayCopies(
  run: SolidScriptBlockRun,
  leaf: SolidScriptGeometryLeaf,
  matrices: readonly THREE.Matrix4[],
): { copy: SolidScriptGeometryLeaf; number: number }[] {
  return matrices.map((matrix, index) => ({
    copy: solidScriptShapeTransform(
      solidScriptShapeClone(run.leafLatest(leaf)),
      solidScriptTransformWorld(run.matrix(), matrix),
    ) as SolidScriptGeometryLeaf,
    number: index + 1,
  }));
}

/**
 * Moves an original onto the start of a Path; with Into the original stays and
 * the moved one goes Into instead. An original already at the start is left as
 * it is, so a received solid is still passed on unchanged.
 *
 * @param run Running line.
 * @param leaf Original.
 * @param first Where the original goes, in the line's own space.
 */
function solidScriptArrayMoveOriginal(
  run: SolidScriptBlockRun,
  leaf: SolidScriptGeometryLeaf,
  first: THREE.Matrix4,
): void {
  if (first.equals(new THREE.Matrix4())) return;
  const moved = solidScriptShapeTransform(run.leafLatest(leaf), solidScriptTransformWorld(run.matrix(), first));
  run.leafReplace(leaf, moved as SolidScriptGeometryLeaf);
}

/**
 * Writes the copy number of an object under .Data.Copy: 0 for the original.
 *
 * @param run Running line.
 * @param leaf Original or copy.
 * @param number Copy number.
 */
function solidScriptArrayNumber(run: SolidScriptBlockRun, leaf: SolidScriptGeometryLeaf, number: number): void {
  const element = run.elements.brush(leaf);
  run.elements.dataWrite(run.elements.data(element), 'copy', 'Copy', number);
}

/** What differs between the three Array blocks. */
interface SolidScriptArraySpec {
  id: string;
  label: string;
  shape: SolidScriptArrayShape;
  description: string;
  manual: string;
  stops: readonly string[];
  fields: readonly SolidScriptCommandParameter[];
  listing: (read: SolidScriptListingValues) => SolidScriptListingPiece[];
}

/** Text every Array block's manual ends with. */
const SOLID_SCRIPT_ARRAY_MANUAL_END =
  'Of is the objects; empty uses [$Selected.Objects]. The copy number of each object is under [Object.Data.Copy], 0 for the original and 1 on for the copies, so later lines can vary by it, such as Move By [=Vector(0, [$Item.Data.Copy] * 0.2, 0)]. Without Into the copies join the result; with Into they are only in that variable, until Output.';

/** Count of an Array block: how many there are in the end. */
const SOLID_SCRIPT_ARRAY_COUNT = solidScriptParameterEach(
  solidScriptParameter(
    'count',
    'Count',
    'count',
    '3',
    `How many there are in the end, the original included, 1 to ${SOLID_SCRIPT_ARRAY_COUNT_MAX}, such as 5.`,
  ),
  'Object',
);

/**
 * Lists the fields of an Array block: Count, its own fields, Of with Where, and
 * Into.
 *
 * @param spec Array block.
 * @returns Fields.
 */
function solidScriptArrayParameters(spec: SolidScriptArraySpec): SolidScriptCommandParameter[] {
  return [
    SOLID_SCRIPT_ARRAY_COUNT,
    ...spec.fields,
    solidScriptParameterOfWhere('Object', '[$Object.Center.Y] > 0'),
    solidScriptParameterOf('objects', '$Selected.Objects', ['Object']),
    solidScriptParameterInto('the copies, an Object list', 'Object List', 'what is made', 'copy'),
  ];
}

/**
 * Builds one Array block from what makes it different.
 *
 * @param spec Array block.
 * @returns Command.
 */
function solidScriptArrayCommand(spec: SolidScriptArraySpec): SolidScriptCommand {
  return new SolidScriptCommand({
    id: spec.id,
    edits: true,
    label: spec.label,
    category: 'Transforms',
    description: spec.description,
    synonyms: ['array', 'repeat', 'copies', 'duplicate'],
    manual: `Makes copies of the objects in Of, so there are Count of each, the original first. The 🔁 Count may vary per object, such as [=[$Index] + 2]. ${spec.manual} ${SOLID_SCRIPT_ARRAY_MANUAL_END}`,
    stops: [
      `A Count below 1 or above ${SOLID_SCRIPT_ARRAY_COUNT_MAX}.`,
      ...spec.stops,
      'Points or paths in Of: Array copies objects.',
    ],
    parameters: solidScriptArrayParameters(spec),
    listing: (read) => [spec.label, read.value('count'), ...spec.listing(read), ...solidScriptListingOf(read)],
    execute: (run) => solidScriptArrayRun(run, spec.shape),
  });
}

/** Array: copies of objects along a line, around a circle or along a path. */
export const SOLID_SCRIPT_COMMANDS_ARRAY: readonly SolidScriptCommand[] = [
  solidScriptArrayCommand({
    id: 'array_in_line',
    label: 'Array In Line',
    shape: 'Line',
    description: 'Copy objects in a line',
    manual:
      'Each copy goes Offset further than the one before. Example: a Cube, then Array In Line 5 Offset 1.5, 0, 0 makes a row of five.',
    stops: [],
    fields: [
      solidScriptParameter(
        'offset',
        'Offset',
        'vector3',
        '2, 0, 0',
        'Metres from one copy to the next, such as 1.5, 0, 0.',
      ),
    ],
    listing: (read) => solidScriptListingOptions([['Offset ', read.value('offset')]]),
  }),
  solidScriptArrayCommand({
    id: 'array_in_circle',
    label: 'Array In Circle',
    shape: 'Circle',
    description: 'Copy objects around a circle',
    manual:
      'The copies turn evenly around Axis through Center over Angle degrees; a whole turn of 360 leaves no copy on top of the original. Example: a post at 3, 0, 0, then Array In Circle 8 makes a ring of eight.',
    stops: ['An Axis of 0, 0, 0.'],
    fields: [
      solidScriptParameter('axis', 'Axis', 'vector3', '0, 1, 0', 'Direction the circle turns around, such as 0, 1, 0.'),
      solidScriptParameter('center', 'Center', 'vector3', '0, 0, 0', 'Point the circle turns around, such as 0, 0, 0.'),
      solidScriptParameter(
        'angle',
        'Angle',
        'number',
        '360',
        'Degrees the copies spread over, such as 180 for half a circle.',
      ),
    ],
    listing: (read) =>
      solidScriptListingOptions([
        read.changed('axis') && ['Axis ', read.value('axis')],
        read.changed('center') && ['Center ', read.value('center')],
        read.changed('angle') && ['Angle ', read.value('angle')],
      ]),
  }),
  solidScriptArrayCommand({
    id: 'array_along_path',
    label: 'Array Along Path',
    shape: 'Along Path',
    description: 'Copy objects evenly along a path',
    manual:
      "The centre of the original moves onto the start of Path and the copies spread evenly along it by length, so every one sits on the Path; a closed Path shares them around the loop. With Align on each one's front (+Z) faces the way the Path runs, its top faces up, and it rolls about the Path by the Path's tilt there (the twist set in the path tools or by Set Tilt, blended between points as Sweep Along Path blends it, counter-clockwise looking back along the Path). Without tilts, or with Align off, nothing rolls. With Into the original stays where it was, and Into lists the moved original first, then the copies. Example: Array Along Path 6 [Rail] Align Yes.",
    stops: ['A Path with fewer than 2 points.'],
    fields: [
      solidScriptParameter(
        'path',
        'Path',
        'points3',
        '[0, 0, 0], [4, 0, 0]',
        'The Path the copies follow, or a list of points, such as [Path].',
      ),
      solidScriptParameter(
        'align',
        'Align',
        'boolean',
        'No',
        "Yes: turn each copy as the Path turns, and roll it by the Path's tilt. No: only move them. Type Yes or No, such as Yes.",
      ),
    ],
    listing: (read) =>
      solidScriptListingOptions([
        ['Path ', read.value('path')],
        read.changed('align') && ['Align ', read.value('align')],
      ]),
  }),
];
