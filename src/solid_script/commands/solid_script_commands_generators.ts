// First, so the generator kinds below load through the catalog.
import { solidScriptGeneratorPieces } from '@/solid_script/language/solid_script_generator_pieces.js';
import { SolidScriptCommand, type SolidScriptCommandParameter } from './solid_script_command.js';
import {
  solidScriptListingOptions,
  type SolidScriptListingPiece,
  type SolidScriptListingValues,
} from './solid_script_command_listing.js';
import type { SolidScriptBlockRun } from '@/solid_script/language/solid_script_machine_types.js';
import type { SolidScriptShape } from '@/solid_script/language/solid_script_shape.js';
import {
  SOLID_SCRIPT_CURVE_ACCEPTS,
  SOLID_SCRIPT_WORDS_ACCEPTS,
  solidScriptParameter,
  solidScriptParameterAnchor,
  solidScriptParameterMode,
} from './solid_script_command_parameters.js';
import { SOLID_SCRIPT_ANCHOR_SOLID, solidScriptAnchorMin } from '@/solid_script/language/solid_script_anchor.js';
import type { SolidScriptBlockArguments } from '@/solid_script/language/solid_script_block_arguments.js';
import * as THREE from 'three';
import { curveEncode } from '@/curve/model/curve_codec.js';
import { solidScriptCurveOf } from '@/solid_script/language/solid_script_curve_of.js';
import { SolidScriptCurveValue } from '@/solid_script/language/solid_script_curve_value.js';
import { solidScriptValueNumber, solidScriptValueText } from '@/solid_script/language/solid_script_value.js';
import type { ModifierStackField } from '@/modifier/stack/modifier_stack_types.js';
import type { ModifierStackKindGenerator } from '@/modifier/stack/kinds/generator/modifier_stack_kind_generator.js';
import { ModifierStackKindCone } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_kind_cone.js';
import { ModifierStackKindCapsule } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_kind_capsule.js';
import { ModifierStackKindTorus } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_kind_torus.js';
import { ModifierStackKindPipe } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_kind_pipe.js';
import { ModifierStackKindPyramid } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_kind_pyramid.js';
import { ModifierStackKindPrism } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_kind_prism.js';
import { ModifierStackKindIcosphere } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_kind_icosphere.js';
import { ModifierStackKindRhombicuboctahedron } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_kind_rhombicuboctahedron.js';
import { ModifierStackKindHollowBox } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_kind_hollow_box.js';
import { ModifierStackKindCurvedStairs } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_kind_curved_stairs.js';
import { ModifierStackKindColumn } from '@/modifier/stack/kinds/generator/modifier_stack_kind_column.js';
import { ModifierStackKindStairs } from '@/modifier/stack/kinds/generator/modifier_stack_kind_stairs.js';
import { ModifierStackKindArch } from '@/modifier/stack/kinds/generator/modifier_stack_kind_arch.js';
import { ModifierStackKindBlastHole } from '@/modifier/stack/kinds/generator/modifier_stack_kind_blast_hole.js';

/** Size of a new generator block's box, in metres. */
const SOLID_SCRIPT_GENERATOR_SIZE = '2, 2, 2';

/**
 * Returns the shape fields of a generator a script block offers: numbers,
 * switches and choices outside the texture, shading and output groups.
 *
 * @param kind Box generator.
 * @returns Fields in inspector order.
 */
/** Inspector field groups excluded from Solid Script generator blocks. */
const SOLID_SCRIPT_GENERATOR_EXCLUDED_GROUPS: ReadonlySet<string> = new Set(['Texture', 'Shading', 'Output']);

function solidScriptGeneratorFields(kind: ModifierStackKindGenerator): ModifierStackField[] {
  return kind.fields.filter(
    (field) =>
      !SOLID_SCRIPT_GENERATOR_EXCLUDED_GROUPS.has(field.group ?? '') &&
      !field.hidden &&
      field.key !== 'operation' &&
      (field.type === 'number' || field.type === 'choice' || field.type === 'boolean' || field.type === 'curve'),
  );
}

/**
 * Script word for a generator choice: the inspector label when that label is
 * only the Center spelling of the stored value, otherwise the stored value.
 *
 * @param choice Inspector choice.
 * @returns Word a script writes.
 */
function solidScriptGeneratorChoiceWord(choice: { value: string; label: string }): string {
  if (choice.label === choice.value.replaceAll('Centre', 'Center')) return choice.label;
  if (/^[a-z]/.test(choice.value)) {
    const clean = choice.label.replace(/\s*\([^)]*\)/g, '').trim();
    if (clean) return clean;
  }
  return choice.value;
}

/**
 * Lists a generator field's script choice words, with longer inspector labels
 * in parentheses when they differ.
 *
 * @param field Generator field.
 * @returns Comma-separated list.
 */
function solidScriptGeneratorChoiceList(field: ModifierStackField): string {
  return (field.choices ?? [])
    .map((choice) => {
      const word = solidScriptGeneratorChoiceWord(choice);
      if (word === choice.label) return word;
      return choice.label.startsWith(`${word} (`) ? choice.label : `${word} (${choice.label})`;
    })
    .join(', ');
}

/**
 * Describes a generator choice field, using inspector display words.
 *
 * @param field Generator choice field.
 * @param hint Field hint.
 * @returns Script field.
 */
function solidScriptGeneratorChoiceParameter(field: ModifierStackField, hint: string): SolidScriptCommandParameter {
  const words = (field.choices ?? []).map(solidScriptGeneratorChoiceWord);
  const fallback =
    words[(field.choices ?? []).findIndex((choice) => choice.value === field.default)] ?? String(field.default);
  return {
    ...solidScriptParameter(
      field.key,
      field.label,
      'message',
      fallback,
      `${hint} One of: ${solidScriptGeneratorChoiceList(field)}. Type one word, such as ${fallback}.`,
    ),
    words: (field.choices ?? []).map((choice) => ({
      word: solidScriptGeneratorChoiceWord(choice),
      detail: choice.label,
    })),
    accepts: SOLID_SCRIPT_WORDS_ACCEPTS,
  };
}

/**
 * Describes a generator field as a script field under the same key and label.
 *
 * @param field Generator field.
 * @returns Script field.
 */
function solidScriptGeneratorParameter(
  field: ModifierStackField,
  kind: ModifierStackKindGenerator,
): SolidScriptCommandParameter {
  const hint = field.hint ?? field.label;
  if (field.type === 'curve') return solidScriptGeneratorCurveParameter(field, kind, hint);
  if (field.type === 'boolean')
    return solidScriptParameter(
      field.key,
      field.label,
      'boolean',
      field.default === true ? 'Yes' : 'No',
      solidScriptGeneratorHintExample(field, hint),
    );
  if (field.type === 'choice') return solidScriptGeneratorChoiceParameter(field, hint);
  const range = field.min !== undefined && field.max !== undefined ? ` From ${field.min} to ${field.max}.` : '';
  const type = field.integer ? 'count' : 'number';
  return solidScriptParameter(
    field.key,
    field.label,
    type,
    String(field.default),
    solidScriptGeneratorHintExample(field, `${hint}${range}`),
  );
}

/**
 * Describes a generator curve field as a script field taking a curve, with the
 * generator's presets and fallback curve.
 *
 * @param field Generator curve field.
 * @param kind Box generator.
 * @param hint Hint text.
 * @returns Script field.
 */
function solidScriptGeneratorCurveParameter(
  field: ModifierStackField,
  kind: ModifierStackKindGenerator,
  hint: string,
): SolidScriptCommandParameter {
  return {
    ...solidScriptParameter(field.key, field.label, 'message', '', solidScriptGeneratorHintExample(field, hint)),
    accepts: SOLID_SCRIPT_CURVE_ACCEPTS,
    curve: {
      presets: field.curvePresets ?? [],
      markers: field.curveMarkers === true,
      fallback: kind.curveFallback(field.key, {}, new THREE.Object3D()),
    },
  };
}

/**
 * Adds a typed example to a generator field hint in the script, without
 * changing the generator node's own hint.
 *
 * @param field Generator field.
 * @param hint Hint text, with any range already appended.
 * @returns Hint for the script field.
 */
function solidScriptGeneratorHintExample(field: ModifierStackField, hint: string): string {
  if (/such as|example/i.test(hint)) return hint;
  if (field.type === 'curve') return `${hint} Pick a curve or type a Curve input, such as [Profile].`;
  if (field.type === 'boolean') return `${hint} Type Yes or No, such as Yes.`;
  const sample = field.integer ? 'a whole number' : 'a number';
  return `${hint} Type ${sample}, such as ${field.default}.`;
}

/**
 * Reads one generator field strictly: a number inside its range, a whole number
 * for counts, Yes or No, or one of the choices.
 *
 * @param args Block fields.
 * @param field Generator field.
 * @returns Parameter value for the generator.
 */
function solidScriptGeneratorValue(args: SolidScriptBlockArguments, field: ModifierStackField): unknown {
  if (field.type === 'curve') return solidScriptGeneratorCurveValue(args, field);
  if (field.type === 'boolean') return args.flag(field.key);
  if (field.type === 'choice') {
    const text = solidScriptValueText(args.value(field.key));
    const choice = (field.choices ?? []).find((entry) => solidScriptGeneratorChoiceWord(entry) === text);
    const words = (field.choices ?? []).map(solidScriptGeneratorChoiceWord);
    if (!choice) throw args.error(field.key, `must be one of ${words.join(', ')}`, text);
    return choice.value;
  }
  const number = solidScriptValueNumber(args.value(field.key));
  if (number === undefined) throw args.error(field.key, 'must be a number', args.value(field.key));
  if (field.integer && !Number.isInteger(number)) throw args.error(field.key, 'must be a whole number', number);
  if ((field.min !== undefined && number < field.min) || (field.max !== undefined && number > field.max))
    throw args.error(field.key, `must be from ${field.min} to ${field.max}`, number);
  return number;
}

/**
 * Reads a generator curve field: a curve, encoded for the generator, or empty
 * text for the generator's own curve.
 *
 * @param args Block fields.
 * @param field Generator curve field.
 * @returns Encoded curve, or an empty text.
 */
function solidScriptGeneratorCurveValue(args: SolidScriptBlockArguments, field: ModifierStackField): unknown {
  const given = args.value(field.key);
  if (!(given instanceof SolidScriptCurveValue) && solidScriptValueText(given).trim() === '') return '';
  const curve = solidScriptCurveOf(given);
  if (!curve) throw args.error(field.key, 'must be a curve, such as a Curve input', solidScriptValueText(given));
  return curveEncode(curve);
}

/**
 * Box generators that fill a box with several brushes, so Into is always a
 * list.
 */
const SOLID_SCRIPT_GENERATOR_INTO_LIST: ReadonlySet<string> = new Set([
  'torus',
  'pipe',
  'hollowBox',
  'curvedStairs',
  'column',
  'stairs',
  'arch',
  'blastHole',
]);

/**
 * Builds the script block of one box generator. It fills a box like the
 * generator node does and takes the generator's own fields.
 *
 * @param kind Box generator.
 * @returns Command.
 */
function solidScriptGeneratorCommand(kind: ModifierStackKindGenerator): SolidScriptCommand {
  const fields = solidScriptGeneratorFields(kind);
  return new SolidScriptCommand({
    id: kind.id,
    label: kind.label,
    category: 'Generators',
    description: `Build a ${kind.label.toLowerCase()} like the generator`,
    intoList: SOLID_SCRIPT_GENERATOR_INTO_LIST.has(kind.id),
    manual: solidScriptGeneratorManual(kind),
    stops: [
      'A size of 0 or less on any axis.',
      'A number outside the range its field allows, or a count with decimals.',
      'A choice that is not one of the listed values.',
    ],
    parameters: solidScriptGeneratorParameters(kind, fields),
    listing: (read) => solidScriptGeneratorListing(kind, fields, read),
    execute: (run) => solidScriptGeneratorRun(kind, fields, run),
  });
}

/**
 * Writes the manual of a box generator's script block.
 *
 * @param kind Box generator.
 * @returns Manual text.
 */
function solidScriptGeneratorManual(kind: ModifierStackKindGenerator): string {
  return `${kind.description} The script block fills a box of the given width (X), height (Y) and depth (Z) in metres, with its middle on the origin by default (Center, Center, Center ⭐); Anchor Center, Bottom, Center ⭐ makes the box stand on the origin. Its other fields are the ones the ${kind.label} generator shows in the inspector, with the same names, so a script can change them with variables and formulas. Mode chooses how each solid combines with the ones before it: Additive, Subtractive or Intersecting. ${SOLID_SCRIPT_GENERATOR_INTO_LIST.has(kind.id) ? 'Into is always a list of the solids it built, even when there is only one. ' : ''}Textures come from the generator holding the script. Example: a ${kind.label} block with Size 2, 3, 2 fills a box two metres wide and three metres tall around the origin.`;
}

/**
 * Lists the fields of a box generator's script block: Size, Anchor, Mode, then
 * the generator's own fields.
 *
 * @param kind Box generator.
 * @param fields Generator fields.
 * @returns Script fields.
 */
function solidScriptGeneratorParameters(
  kind: ModifierStackKindGenerator,
  fields: readonly ModifierStackField[],
): SolidScriptCommandParameter[] {
  return [
    solidScriptParameter(
      'size',
      'Size',
      'vector3',
      SOLID_SCRIPT_GENERATOR_SIZE,
      'Width (X), height (Y) and depth (Z) of the box it fills, in metres, such as 2, 2, 2.',
    ),
    solidScriptParameterAnchor(SOLID_SCRIPT_ANCHOR_SOLID),
    solidScriptParameterMode(),
    ...fields.map((field) => solidScriptGeneratorParameter(field, kind)),
  ];
}

/**
 * Writes the line of a box generator's script block as the editor shows it.
 *
 * @param kind Box generator.
 * @param fields Generator fields.
 * @param read Reads the line's fields.
 * @returns Listing parts.
 */
function solidScriptGeneratorListing(
  kind: ModifierStackKindGenerator,
  fields: readonly ModifierStackField[],
  read: SolidScriptListingValues,
): SolidScriptListingPiece[] {
  return [
    kind.label,
    read.value('size'),
    ...solidScriptListingOptions([
      read.changed('anchor') && ['Anchor ', read.value('anchor')],
      read.changed('mode') && ['Mode ', read.value('mode')],
      ...fields.map((field) => read.changed(field.key) && [`${field.label} `, read.value(field.key)]),
    ]),
  ];
}

/**
 * Runs a box generator's script block: fills the box like the generator node
 * and tags each solid with the generator's role.
 *
 * @param kind Box generator.
 * @param fields Generator fields.
 * @param run Running line.
 * @returns Shapes.
 */
function solidScriptGeneratorRun(
  kind: ModifierStackKindGenerator,
  fields: readonly ModifierStackField[],
  run: SolidScriptBlockRun,
): SolidScriptShape[] {
  const args = run.fields();
  const [x, y, z] = args.vector('size', [2, 2, 2]) as [number, number, number];
  for (const value of [x, y, z]) args.positive('size', value);
  const parameters = Object.fromEntries(fields.map((field) => [field.key, solidScriptGeneratorValue(args, field)]));
  const min = solidScriptAnchorMin([x, y, z], args.anchor(SOLID_SCRIPT_ANCHOR_SOLID)) as [number, number, number];
  const pieces = solidScriptGeneratorPieces(kind.id, parameters, { size: [x, y, z], min });
  const role = 'direction' in parameters ? `${kind.id} ${String(parameters['direction'])}` : kind.id;
  return pieces
    .flatMap((piece) => run.solid(piece.body, piece.faceUvs))
    .map((shape) => (shape.kind === 'solid' ? { ...shape, role } : shape));
}

/** Commands that build the shapes of the box generators. */
export const SOLID_SCRIPT_COMMANDS_GENERATORS: readonly SolidScriptCommand[] = [
  new ModifierStackKindCone(),
  new ModifierStackKindCapsule(),
  new ModifierStackKindTorus(),
  new ModifierStackKindPipe(),
  new ModifierStackKindPyramid(),
  new ModifierStackKindPrism(),
  new ModifierStackKindRhombicuboctahedron(),
  new ModifierStackKindIcosphere(),
  new ModifierStackKindHollowBox(),
  new ModifierStackKindCurvedStairs(),
  new ModifierStackKindColumn(),
  new ModifierStackKindStairs(),
  new ModifierStackKindArch(),
  new ModifierStackKindBlastHole(),
].map(solidScriptGeneratorCommand);
