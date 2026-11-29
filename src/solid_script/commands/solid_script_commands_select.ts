import { solidScriptParameterEach } from './solid_script_command_each.js';
import { solidScriptKindNamed } from '@/solid_script/language/solid_script_kinds.js';
import { SolidScriptCommand, type SolidScriptCommandWord } from './solid_script_command.js';
import type { SolidScriptCommandCategory } from './solid_script_command.js';
import {
  solidScriptListingOptions,
  type SolidScriptListingPiece,
  type SolidScriptListingValues,
} from './solid_script_command_listing.js';
import type { SolidScriptShape } from '@/solid_script/language/solid_script_shape.js';
import {
  solidScriptParameterInto,
  solidScriptOfAccepts,
  solidScriptParameterOf,
  solidScriptParameterOptional,
  solidScriptParameterRest,
  solidScriptParameterWords,
} from './solid_script_command_parameters.js';
import { solidScriptFaceWrite } from './solid_script_face_of.js';
import type { SolidScriptBlockRun } from '@/solid_script/language/solid_script_machine_types.js';
import type { SolidScriptSelectedKind } from '@/solid_script/language/solid_script_machine_variables.js';
import { SOLID_SCRIPT_SELECT_BETWEEN, solidScriptOfEmpty } from '@/solid_script/language/solid_script_select.js';
import { solidScriptConditionHolds } from '@/solid_script/language/solid_script_condition.js';
import { solidScriptGeometryLeaves } from '@/solid_script/language/solid_script_geometry.js';
import { SolidScriptElement, type SolidScriptValue } from '@/solid_script/language/solid_script_value.js';

/** Ways How adds a pick to the one before. */
const SOLID_SCRIPT_SELECT_HOW: readonly SolidScriptCommandWord[] = [
  { word: 'New', detail: 'Start a new pick' },
  { word: 'Add', detail: 'Pick more' },
  { word: 'Remove', detail: 'Drop these from the pick' },
];

/** What these lines pick. */
type SolidScriptSelectItem = 'Object' | 'Edge' | 'Vertex';

/** Palette group of each kind of pick, also the name of its $Selected list. */
const SOLID_SCRIPT_SELECT_GROUPS = {
  Object: 'Objects',
  Edge: 'Edges',
  Vertex: 'Vertices',
} as const satisfies Record<SolidScriptSelectItem, SolidScriptCommandCategory>;

/** What one Select line picks. */
interface SolidScriptSelectKind {
  id: string;
  label: string;
  /** Plural, as in messages. */
  many: string;
  /** Example for the manual. */
  example: string;
  /** Name of the value a Where condition reads, such as Edge. */
  item: SolidScriptSelectItem;
  selected: SolidScriptSelectedKind;
  /** Kinds of element it picks from. */
  from: readonly string[];
  words: readonly SolidScriptCommandWord[];
  /** Lists the items of an element. */
  items: (run: SolidScriptBlockRun, element: SolidScriptElement) => SolidScriptElement[];
  /** Replaces Of as the pool to pick from, such as every built brush. */
  pool?: (run: SolidScriptBlockRun) => SolidScriptElement[];
}

/**
 * Reads the elements a Select line picks from: its Of, else [$Selected.Faces]
 * when faces are picked, else [$Selected.Objects].
 *
 * @param run Running line.
 * @param kind What it picks.
 * @returns Elements.
 */
function solidScriptSelectFrom(run: SolidScriptBlockRun, kind: SolidScriptSelectKind): SolidScriptElement[] {
  if (kind.pool) return kind.pool(run);
  const given = run.ofValues();
  const faces = run.selectedGet('faces');
  const from = given ?? (faces.length > 0 ? faces : run.selectedGet('objects'));
  if (from.length === 0)
    throw new Error(
      given
        ? `${kind.label} has no ${kind.many} in Of; check that Of holds objects, faces or edges`
        : solidScriptOfEmpty(kind.label, faces.length > 0 ? 'faces' : 'objects'),
    );
  return from.map((value) => {
    if (!(value instanceof SolidScriptElement) || !kind.from.includes(value.kind))
      throw new Error(`${kind.label} picks from objects, faces or edges, not ${solidScriptKindNamed(value)}`);
    return value;
  });
}

/**
 * Lists every item of the elements once.
 *
 * @param run Running line.
 * @param kind What it picks.
 * @returns Items.
 */
function solidScriptSelectItems(run: SolidScriptBlockRun, kind: SolidScriptSelectKind): SolidScriptElement[] {
  const items: SolidScriptElement[] = [];
  for (const element of solidScriptSelectFrom(run, kind))
    for (const item of kind.items(run, element)) if (!items.includes(item)) items.push(item);
  return items;
}

/**
 * Joins a pick with the one before as How says, and writes it.
 *
 * @param run Running line.
 * @param kind What it picks.
 * @param picked Picked items.
 */
function solidScriptSelectWrite(
  run: SolidScriptBlockRun,
  kind: SolidScriptSelectKind,
  picked: SolidScriptValue[],
): void {
  const how = run.text('how').trim();
  if (!SOLID_SCRIPT_SELECT_HOW.some((entry) => entry.word === how))
    throw new Error(`How must be New, Add or Remove, not "${how}"`);
  const before = how === 'New' ? [] : run.selectedGet(kind.selected);
  const after =
    how === 'Remove'
      ? before.filter((item) => !picked.includes(item))
      : [...before, ...picked.filter((item) => !before.includes(item))];
  run.selectedSet(kind.selected, after);
  const into = run.text('into').trim();
  if (into !== '') run.variableSet(into.replace(/^\[(.*)\]$/s, '$1'), after);
}

/**
 * The Of field of a Select line.
 *
 * @param kind What it picks.
 * @returns Parameter.
 */
function solidScriptSelectOf(kind: SolidScriptSelectKind) {
  if (kind.pool) {
    return {
      ...solidScriptParameterOptional(
        'of',
        'Of',
        'value',
        'The objects to pick from: a variable such as [Wall], a list, or a Name given to objects; empty uses every object built so far, and those a modifier has received.',
      ),
      nameGroups: ['Objects', 'Parts'] as const,
      accepts: solidScriptOfAccepts(['Object']),
    };
  }
  return solidScriptParameterOf(`objects, faces or edges to pick ${kind.many} of`, '$Selected.Faces', [
    'Object',
    'Face',
    'Edge',
  ]);
}

/**
 * The member a Where example of a Select line tests: Length for edges, Size.X
 * for objects and Position.Y otherwise.
 *
 * @param kind What it picks.
 * @returns Member name.
 */
function solidScriptSelectExampleMember(kind: SolidScriptSelectKind): string {
  if (kind.item === 'Edge') return 'Length';
  return kind.item === 'Object' ? 'Size.X' : 'Position.Y';
}

/**
 * The manual text of a Select line.
 *
 * @param kind What it picks.
 * @returns Manual.
 */
function solidScriptSelectManual(kind: SolidScriptSelectKind): string {
  return `Picks ${kind.many} and puts them in [$Selected.${SOLID_SCRIPT_SELECT_GROUPS[kind.item]}], where lines with an empty Of find them. ${kind.item === 'Object' ? 'Of says which objects to pick from, solids and meshes alike; empty uses every object built so far, and those a modifier has received.' : 'Of says where to pick from: objects, faces or edges; empty uses [$Selected.Faces], or [$Selected.Objects] when no faces are picked.'} Which All keeps every one, the same as a Where left off. Which Between keeps the ${kind.many} between this ${kind.label} and the previous one. Where is a 🔁 condition each remaining one must pass, with [$${kind.item}] the item being tested, such as [$${kind.item}.${solidScriptSelectExampleMember(kind)}] > 1, and [$Index] its number from 0. Left off, Where keeps what Which picked. How adds to or removes from the ${kind.many} picked before. Into also writes them to a variable, a ${kind.item} list, and Rest the ${kind.many} looked at but not picked, so one line can split them in two. Example: ${kind.example}`;
}

/**
 * The Which field of a Select line.
 *
 * @param kind What it picks.
 * @returns Parameter.
 */
function solidScriptSelectWhich(kind: SolidScriptSelectKind) {
  const words = kind.words.map((entry) => entry.word);
  return solidScriptParameterWords(
    'which',
    'Which',
    'text',
    'All',
    `How to pick. One of: ${words.join(', ')}. Type one word, such as All.`,
    kind.words,
  );
}

/**
 * The Where field of a Select line.
 *
 * @param kind What it picks.
 * @returns Parameter.
 */
function solidScriptSelectWhere(kind: SolidScriptSelectKind) {
  return solidScriptParameterEach(
    solidScriptParameterOptional(
      'where',
      'Where',
      'condition',
      `A condition each of the ${kind.many} must pass, such as [$${kind.item}.${solidScriptSelectExampleMember(kind)}] > 1. Left off keeps every one Which picked.`,
    ),
    kind.item,
  );
}

/**
 * The fields of a Select line.
 *
 * @param kind What it picks.
 * @returns Parameters.
 */
function solidScriptSelectParameters(kind: SolidScriptSelectKind) {
  return [
    solidScriptSelectWhich(kind),
    solidScriptSelectWhere(kind),
    solidScriptSelectOf(kind),
    solidScriptParameterWords(
      'how',
      'How',
      'text',
      'New',
      'New starts again, Add picks more, Remove drops them. One of: New, Add, Remove. Type one word, such as Add.',
      SOLID_SCRIPT_SELECT_HOW,
    ),
    solidScriptParameterInto(
      `the picked ${kind.many}, a ${kind.item} list`,
      `${kind.item} List`,
      'what is made',
      'label',
    ),
    solidScriptParameterRest(kind.many, `${kind.item} List`),
  ];
}

/**
 * Lists a Select line as text.
 *
 * @param kind What it picks.
 * @param read Reads the line's fields.
 * @returns Listing pieces.
 */
function solidScriptSelectListing(
  kind: SolidScriptSelectKind,
  read: SolidScriptListingValues,
): SolidScriptListingPiece[] {
  return [
    kind.label,
    ' ',
    read.value('which'),
    ...(read.text('where').trim() === '' ? [] : [' Where ', read.value('where')]),
    ...(read.text('of') === '' ? [] : [' Of ', read.value('of')]),
    ...solidScriptListingOptions([read.changed('how') && ['How ', read.value('how')]]),
    ...(read.text('into') === '' ? [] : [' Into ', read.value('into')]),
    ...(read.text('rest') === '' ? [] : [' Rest ', read.value('rest')]),
  ];
}

/**
 * Runs a Select line: picks from the pool with Which and Where, and writes the
 * picked items and the rest.
 *
 * @param kind What it picks.
 * @param run Running line.
 * @returns No shapes.
 */
function solidScriptSelectExecute(kind: SolidScriptSelectKind, run: SolidScriptBlockRun): SolidScriptShape[] {
  const pool = solidScriptSelectItems(run, kind);
  const which = run.text('which').trim();
  if (which !== 'All' && which !== SOLID_SCRIPT_SELECT_BETWEEN)
    throw new Error(`Which must be one of ${kind.words.map((entry) => entry.word).join(', ')}, not "${which}"`);
  const chosen = which === SOLID_SCRIPT_SELECT_BETWEEN ? run.selectFresh(kind.selected, pool) : pool;
  const picked = chosen.filter((item, index) =>
    solidScriptConditionHolds(run, 'where', { [`$${kind.item}`]: item, $Index: index, $Count: chosen.length }),
  );
  run.selectNote(kind.selected, pool);
  solidScriptSelectWrite(run, kind, picked);
  solidScriptFaceWrite(
    run,
    'rest',
    pool.filter((item) => !picked.includes(item)),
  );
  return [];
}

/**
 * Builds one Select line.
 *
 * @param kind What it picks.
 * @returns Command.
 */
function solidScriptSelectCommand(kind: SolidScriptSelectKind): SolidScriptCommand {
  return new SolidScriptCommand({
    id: kind.id,
    label: kind.label,
    category: SOLID_SCRIPT_SELECT_GROUPS[kind.item],
    description: `Pick ${kind.many}`,
    manual: solidScriptSelectManual(kind),
    stops: [
      'No objects to pick from.',
      'A Which that is not one of the choices.',
      `An Of that is not objects, faces or edges.`,
    ],
    parameters: solidScriptSelectParameters(kind),
    listing: (read) => solidScriptSelectListing(kind, read),
    execute: (run) => solidScriptSelectExecute(kind, run),
  });
}

/**
 * The brushes Select Objects picks from when Of is empty: every brush and mesh
 * built so far, and those a modifier has received.
 *
 * @param run Running line.
 * @returns Brushes, each once.
 */
function solidScriptSelectBrushPool(run: SolidScriptBlockRun): SolidScriptElement[] {
  const given = run.ofValues();
  if (given) {
    if (given.length === 0) throw new Error('Select Objects has no solids in Of; check that Of holds solids');
    return given.map((value) => {
      if (!(value instanceof SolidScriptElement) || value.kind !== 'brush')
        throw new Error(`Select Objects picks from objects, not ${solidScriptKindNamed(value)}`);
      return value;
    });
  }
  const leaves = [...solidScriptGeometryLeaves(run.built()), ...run.receivedLatest()];
  const brushes: SolidScriptElement[] = [];
  for (const leaf of leaves) {
    const brush = run.elements.brush(leaf);
    if (!brushes.includes(brush)) brushes.push(brush);
  }
  if (brushes.length === 0)
    throw new Error('Select Objects has no objects to pick from; add one such as Cube or Input Objects above it');
  return brushes;
}

/** Select Objects, Select Edges and Select Vertices. */
export const SOLID_SCRIPT_COMMANDS_SELECT: readonly SolidScriptCommand[] = [
  solidScriptSelectCommand({
    id: 'select_objects',
    label: 'Select Objects',
    many: 'objects',
    example: 'Cube, Select Objects, then Clip cuts those objects.',
    item: 'Object',
    selected: 'objects',
    from: ['brush'],
    words: [
      { word: 'All', detail: 'Every object, the same as a Where left off' },
      {
        word: SOLID_SCRIPT_SELECT_BETWEEN,
        detail:
          'The objects between this Select Objects and the previous one. Example: Cube, Select Objects, Cube, then Select Objects Which Between picks only the second Cube.',
      },
    ],
    items: (_run, element) => [element],
    pool: solidScriptSelectBrushPool,
  }),
  solidScriptSelectCommand({
    id: 'select_edges',
    label: 'Select Edges',
    many: 'edges',
    example: 'Cube, then Select Edges Where [$Edge.Length] > 0.5 and Bevel Edges rounds those edges.',
    item: 'Edge',
    selected: 'edges',
    from: ['brush', 'face', 'edge'],
    words: [
      { word: 'All', detail: 'Every edge, the same as a Where left off' },
      {
        word: SOLID_SCRIPT_SELECT_BETWEEN,
        detail:
          "The edges between this Select Edges and the previous one. Example: Cube, Select Edges, Cube, then Select Edges Which Between picks only the second Cube's edges.",
      },
    ],
    items: (run, element) => run.elements.edges(element).map((edge) => run.elements.edge(edge)),
  }),
  solidScriptSelectCommand({
    id: 'select_vertices',
    label: 'Select Vertices',
    many: 'corners',
    example: 'Cube, then Select Vertices Where [$Vertex.Position.Y] > 0 Into Up, and Print [Up.Count] shows 4.',
    item: 'Vertex',
    selected: 'vertices',
    from: ['brush', 'face', 'edge'],
    words: [
      { word: 'All', detail: 'Every corner, the same as a Where left off' },
      {
        word: SOLID_SCRIPT_SELECT_BETWEEN,
        detail:
          "The corners between this Select Vertices and the previous one. Example: Cube, Select Vertices, Cube, then Select Vertices Which Between picks only the second Cube's corners.",
      },
    ],
    items: (run, element) => {
      const leaf = run.elements.leaf(element);
      return run.elements.vertices(element).map((vertex) => run.elements.vertex(leaf, vertex));
    },
  }),
];
