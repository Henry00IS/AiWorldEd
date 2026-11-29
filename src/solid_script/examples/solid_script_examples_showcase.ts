import type { SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import {
  solidScriptExampleBlock,
  solidScriptExampleInput,
  solidScriptExampleLine,
  solidScriptExampleNote,
  solidScriptExamplePoint,
  solidScriptExampleRepeat,
  solidScriptExampleSet,
} from './solid_script_example_lines.js';

/**
 * Lines of one curved piece between two angles: four corners at each angle,
 * from a function of the angle. The corners of a piece do not need to lie in
 * flat faces; the solid wraps them, so a twisted slope still makes a clean
 * convex piece.
 *
 * @param from Start angle as field text.
 * @param to End angle as field text.
 * @param corners Four corner formulas that use [a] for the angle.
 * @param label Name of the piece, so its texture can follow the turn later.
 * @returns Lines.
 */
function solidScriptExampleSweepPiece(
  from: string,
  to: string,
  corners: readonly string[],
  label: string,
): SolidScriptLine[] {
  return solidScriptExampleBlock('polyhedron', { label }, [
    ...solidScriptExampleBlock(
      'for_each',
      { variable: 'A', list: `${from}, ${to}` },
      corners.map(solidScriptExamplePoint),
    ),
  ]);
}

/**
 * Line that runs the texture of every piece with one name along the turn.
 *
 * @param label Name of the pieces.
 * @returns Line.
 */
function solidScriptExampleFollowTurn(label: string): SolidScriptLine {
  return solidScriptExampleLine('project_path_uvs', { path: '[Path]', upright: 'Yes', of: label });
}

/**
 * A spiral staircase with a smooth sloped underside, an outer stringer, posts
 * and a handrail.
 */
export const SOLID_SCRIPT_EXAMPLE_SPIRAL_STAIRCASE: readonly SolidScriptLine[] = [
  ...solidScriptExampleNote(
    'This is a showcase of a finished piece. If you are new, start with Wall With a Doorway under Basics, then come back. The staircase fills the generator box, [Box]: treads go around a center column, with a smooth slope below, a stringer and a handrail.',
  ),
  solidScriptExampleInput('Steps', 'Count', '18', { label: 'Steps', min: '3', max: '128' }),
  solidScriptExampleInput('Turn', 'Number', '360', { label: 'Turn', min: '30', max: '1440' }),
  solidScriptExampleInput('Smooth', 'Count', '4', { label: 'Smoothness', min: '1', max: '16' }),
  solidScriptExampleSet('Total', '[$Box.Height]'),
  solidScriptExampleSet('OuterMax', '[=Min([$Box.Width], [$Box.Depth]) / 2]'),
  solidScriptExampleSet('Stringer', '[=[OuterMax] * 0.044]'),
  solidScriptExampleSet('Outer', '[=[OuterMax] - [Stringer]]'),
  solidScriptExampleSet('Inner', '[=[Outer] * 0.17]'),
  solidScriptExampleSet('Height', '[=[Total] * 0.7]'),
  solidScriptExampleSet('RailHeight', '[=[Total] * 0.19]'),
  solidScriptExampleSet('Tread', '[=[Height] * 0.019]'),
  solidScriptExampleSet('Soffit', '[=[Height] * 0.081]'),
  solidScriptExampleSet('Lip', '[=[Height] * 0.0125]'),
  solidScriptExampleSet('Post', '[=[Outer] * 0.011]'),
  solidScriptExampleSet('Rail', '[=[Outer] * 0.039]'),
  solidScriptExampleSet('RailThick', '[=[Height] * 0.009]'),
  solidScriptExampleSet('Rise', '[=[Height] / [Steps]]'),
  solidScriptExampleSet('Per', '[=[Turn] / [Steps]]'),
  solidScriptExampleSet('Base', '[=-[$Box.Extents.Y] + [Soffit]]'),
  ...solidScriptExampleNote('RingPoint takes the width across a ring, twice its radius, at an angle and a height.'),
  solidScriptExampleSet('InnerWidth', '[=[Inner] * 2]'),
  solidScriptExampleSet('OuterWidth', '[=[Outer] * 2]'),
  solidScriptExampleSet('RailWidth', '[=[OuterWidth] - [Outer] * 0.111]'),
  ...solidScriptExampleNote('The slope rises evenly with the angle, through the front edge of every tread.'),
  ...solidScriptExampleBlock('function', { name: 'Slope', parameters: 'Angle' }, [
    solidScriptExampleLine('return', { value: '[=[Base] + [Rise] * [$Local.Angle] / [Per]]' }),
  ]),
  ...solidScriptExampleBlock('transform', { move: '0, [Base], 0' }, [
    solidScriptExampleLine('cylinder', {
      h: '[=[Height] + [RailHeight]]',
      r1: '[Inner]',
      r2: '[Inner]',
      sides: '24',
      anchor: 'Center, Bottom, Center',
    }),
  ]),
  ...solidScriptExampleRepeat('S', '0', '[Steps]', [
    solidScriptExampleSet('Top', '[=[Base] + [Rise] * ([S] + 1)]'),
    ...solidScriptExampleRepeat('P', '0', '[Smooth]', [
      ...solidScriptExampleSweepPiece(
        '[=[Per] * ([S] + [P] / [Smooth])]',
        '[=[Per] * ([S] + ([P] + 1) / [Smooth])]',
        [
          '[=RingPoint([A], [InnerWidth], [Top] - [Tread])]',
          '[=RingPoint([A], [OuterWidth], [Top] - [Tread])]',
          '[=RingPoint([A], [OuterWidth], [Top])]',
          '[=RingPoint([A], [InnerWidth], [Top])]',
        ],
        'Tread',
      ),
    ]),
    solidScriptExampleSet('Middle', '[=[Per] * ([S] + 0.5)]'),
    ...solidScriptExampleBlock('transform', { move: '[=RingPoint([Middle], [RailWidth], [Top])]' }, [
      solidScriptExampleLine('cylinder', {
        h: '[RailHeight]',
        r1: '[Post]',
        r2: '[Post]',
        sides: '8',
        anchor: 'Center, Bottom, Center',
      }),
    ]),
  ]),
  ...solidScriptExampleNote(
    'The slope, the outer stringer and the handrail follow the turn in small twisted pieces, so they look smooth.',
  ),
  solidScriptExampleSet('Pieces', '[=[Steps] * [Smooth]]'),
  ...solidScriptExampleRepeat('K', '0', '[Pieces]', [
    solidScriptExampleSet('From', '[=[Turn] * [K] / [Pieces]]'),
    solidScriptExampleSet('To', '[=[Turn] * ([K] + 1) / [Pieces]]'),
    ...solidScriptExampleSweepPiece(
      '[From]',
      '[To]',
      [
        '[=RingPoint([A], [InnerWidth], Slope([A]) - [Tread])]',
        '[=RingPoint([A], [OuterWidth], Slope([A]) - [Tread])]',
        '[=RingPoint([A], [OuterWidth], Slope([A]) - [Soffit])]',
        '[=RingPoint([A], [InnerWidth], Slope([A]) - [Soffit])]',
      ],
      'Slope',
    ),
    ...solidScriptExampleSweepPiece(
      '[From]',
      '[To]',
      [
        '[=RingPoint([A], [OuterWidth], Slope([A]) - [Soffit])]',
        '[=RingPoint([A], [OuterWidth] + [Stringer], Slope([A]) - [Soffit])]',
        '[=RingPoint([A], [OuterWidth] + [Stringer], Slope([A]) + [Rise] + [Lip])]',
        '[=RingPoint([A], [OuterWidth], Slope([A]) + [Rise] + [Lip])]',
      ],
      'Stringer',
    ),
    ...solidScriptExampleNote(
      'The handrail runs through the post tops: a post stands half a step past the front edge.',
    ),
    ...solidScriptExampleSweepPiece(
      '[From]',
      '[To]',
      [
        '[=RingPoint([A], [RailWidth] - [Rail], Slope([A]) + [Rise] * 0.5 + [RailHeight] - [RailThick])]',
        '[=RingPoint([A], [RailWidth] + [Rail], Slope([A]) + [Rise] * 0.5 + [RailHeight] - [RailThick])]',
        '[=RingPoint([A], [RailWidth] + [Rail], Slope([A]) + [Rise] * 0.5 + [RailHeight] + [RailThick])]',
        '[=RingPoint([A], [RailWidth] - [Rail], Slope([A]) + [Rise] * 0.5 + [RailHeight] + [RailThick])]',
      ],
      'Handrail',
    ),
  ]),
  ...solidScriptExampleNote(
    'Project Path UVs runs the texture of each curved part along the turn, piece after piece. Path lists one point where each piece starts and ends.',
  ),
  solidScriptExampleLine('clear_variable', { name: 'Path' }),
  ...solidScriptExampleRepeat('K', '0', '[=[Pieces] + 1]', [
    solidScriptExampleLine('add_item', {
      value: '[=RingPoint([Turn] * [K] / [Pieces], [OuterWidth], 0)]',
      list: 'Path',
    }),
  ]),
  ...['Tread', 'Slope', 'Stringer', 'Handrail'].map(solidScriptExampleFollowTurn),
];
