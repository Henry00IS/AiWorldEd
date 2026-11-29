import { describe, expect, it } from 'vitest';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptUvPair, solidScriptUvsFromValue } from '@/solid_script/language/solid_script_uvs.js';
import { solidScriptVectorReadWritten } from '@/solid_script/language/solid_script_vector.js';

const END: SolidScriptLine = { command: 'end' };
const CUBE: SolidScriptLine = { command: 'cube', values: { size: '2, 2, 2', anchor: 'Center, Center, Center' } };

/**
 * Makes a line.
 *
 * @param command Command id.
 * @param values Field values.
 * @returns Line.
 */
function line(command: string, values: Record<string, string> = {}): SolidScriptLine {
  return { command, values };
}

/**
 * Makes a Set line.
 *
 * @param name Variable.
 * @param value Value.
 * @returns Line.
 */
function set(name: string, value: string): SolidScriptLine {
  return line('variable', { name, value });
}

/**
 * Makes an Echo line.
 *
 * @param value What to write.
 * @returns Line.
 */
function echo(value: string): SolidScriptLine {
  return line('echo', { value });
}

/**
 * Runs lines and returns what Echo wrote, or the error.
 *
 * @param lines Lines.
 * @returns Messages or the error.
 */
function run(lines: SolidScriptLine[]): string[] | string {
  const result = solidScriptProgramRun(solidScriptDocumentCreate(lines));
  return result.error ? result.error.message : result.messages;
}

/** A mesh cube with every face selected. */
const MESH_FACES = [
  line('mesh_from_solids'),
  CUBE,
  END,
  line('select_objects'),
  line('select_faces', { which: 'All' }),
];

/** A cube with every vertex selected. */
const VERTICES = [CUBE, line('select_objects'), line('select_vertices', { which: 'All' })];

/**
 * Known planar UVs of a quad, used so later corner writes start from a fixed
 * map.
 */
const QUAD_UVS = '[0, 0], [1, 0], [1, 1], [0, 1]';

describe('Set Face.UVs(0) to two or three numbers', () => {
  it('sets corner 0 of each selected mesh face from two numbers, the way Henry wrote it', () => {
    expect(
      run([
        ...MESH_FACES,
        set('$Selected.Faces(0).UVs', QUAD_UVS),
        set('$Selected.Faces.UVs(0)', '0.2, 0.4'),
        echo('[$Selected.Faces(0).UVs]'),
      ]),
    ).toEqual(['[[0.2, 0.4, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]']);
  });

  it('sets the same corner from three numbers and ignores Z', () => {
    expect(
      run([
        ...MESH_FACES,
        set('$Selected.Faces(0).UVs', QUAD_UVS),
        set('$Selected.Faces.UVs(0)', '0.2, 0.4, 0.5'),
        echo('[$Selected.Faces(0).UVs(0)]'),
      ]),
    ).toEqual(['[0.2, 0.4, 0]']);
  });

  it('sets that corner on every selected face, and leaves the other corners', () => {
    expect(
      run([
        ...MESH_FACES,
        set('$Selected.Faces.UVs(0)', '0.2, 0.4'),
        echo('[$Selected.Faces(0).UVs(0)]'),
        echo('[$Selected.Faces(1).UVs(0)]'),
        echo('[$Selected.Faces(0).UVs.Count]'),
      ]),
    ).toEqual(['[0.2, 0.4, 0]', '[0.2, 0.4, 0]', '4']);
  });

  it('reads spaces, negatives, and a vector in brackets', () => {
    const cases: [string, string][] = [
      ['  -0.25 ,  1.5  ', '[-0.25, 1.5, 0]'],
      ['[0.2, 0.4]', '[0.2, 0.4, 0]'],
      ['[0.2, 0.4, 7]', '[0.2, 0.4, 0]'],
    ];
    for (const [value, shown] of cases)
      expect(
        run([...MESH_FACES, set('$Selected.Faces(0).UVs(1)', value), echo('[$Selected.Faces(0).UVs(1)]')]),
        value,
      ).toEqual([shown]);
  });

  it('reads the UV from a vector variable, a text variable, and a list of one vector', () => {
    expect(
      run([
        ...MESH_FACES,
        set('UV', '0.3, 0.6'),
        set('$Selected.Faces(0).UVs(0)', '[UV]'),
        echo('[$Selected.Faces(0).UVs(0)]'),
      ]),
    ).toEqual(['[0.3, 0.6, 0]']);
    expect(
      run([
        ...MESH_FACES,
        set('T', '"-0.2, 0.8"'),
        set('$Selected.Faces(0).UVs(0)', '[T]'),
        echo('[$Selected.Faces(0).UVs(0)]'),
      ]),
    ).toEqual(['[-0.2, 0.8, 0]']);
    expect(
      run([
        ...MESH_FACES,
        set('$Selected.Faces(0).UVs(0)', '[=List([0.15, 0.45])]'),
        echo('[$Selected.Faces(0).UVs(0)]'),
      ]),
    ).toEqual(['[0.15, 0.45, 0]']);
  });

  it('reads the corner number from a variable', () => {
    expect(
      run([
        ...MESH_FACES,
        set('$Selected.Faces(0).UVs', QUAD_UVS),
        set('N', '2'),
        set('$Selected.Faces(0).UVs([N])', '0.7, 0.1'),
        echo('[$Selected.Faces(0).UVs]'),
      ]),
    ).toEqual(['[[0, 0, 0], [1, 0, 0], [0.7, 0.1, 0], [0, 1, 0]]']);
  });

  it('sets Face.UVs(2) on one face, not as if the face list had one item', () => {
    expect(
      run([
        ...MESH_FACES,
        set('Face', '[$Selected.Faces(0)]'),
        set('Face.UVs', QUAD_UVS),
        set('Face.UVs(2)', '0.4, 0.9'),
        echo('[Face.UVs]'),
      ]),
    ).toEqual(['[[0, 0, 0], [1, 0, 0], [0.4, 0.9, 0], [0, 1, 0]]']);
  });

  it('still sets every corner of one face when the value is a list of pairs', () => {
    expect(
      run([
        ...MESH_FACES,
        set('$Selected.Faces.UVs(1)', '[0, 0], [3, 0], [3, 3], [0, 3]'),
        echo('[$Selected.Faces(1).UVs]'),
        echo('[$Selected.Faces(0).UVs]'),
      ]),
    ).toEqual(['[[0, 0, 0], [3, 0, 0], [3, 3, 0], [0, 3, 0]]', expect.not.stringContaining('[3, 3, 0]')]);
  });

  it('sets one corner of a triangular solid face, where any UVs still lie on a plane', () => {
    expect(
      run([
        { command: 'icosphere' },
        line('select_objects'),
        line('select_faces', { which: 'All' }),
        set('$Selected.Faces(0).UVs(0)', '0.2, 0.4'),
        echo('[$Selected.Faces(0).UVs(0)]'),
      ]),
    ).toEqual(['[0.2, 0.4, 0]']);
  });

  it('stops when one corner of a solid quad would leave a mapping that is not planar', () => {
    const message = run([
      CUBE,
      line('select_objects'),
      line('select_faces', { which: 'All' }),
      set('$Selected.Faces(0).UVs', QUAD_UVS),
      set('$Selected.Faces(0).UVs(0)', '0.2, 0.4'),
    ]);
    expect(message).toMatch(/do not lie on a plane/);
  });

  it('stops with a clear message when the corner number is past the end or missing', () => {
    expect(run([...MESH_FACES, set('$Selected.Faces(0).UVs(9)', '0.2, 0.4')])).toContain(
      'there are 4 corners, numbered from 0',
    );
    expect(run([...MESH_FACES, set('$Selected.Faces(0).UVs()', '0.2, 0.4')])).toMatch(
      /UVs\(\) needs a corner number, such as .*UVs\(0\)/,
    );
  });

  it('stops with a two-number example when the count is wrong, and rejects NaN and Infinity', () => {
    const cases: [string, string][] = [
      ['0.2', 'needs two or three numbers, such as 0, 0'],
      ['0.2, 0.4, 0.5, 0.6', 'needs two or three numbers, such as 0, 0'],
      ['"NaN, 0"', 'needs two or three numbers, such as 0, 0'],
      ['"Infinity, 1"', 'needs two or three numbers, such as 0, 0'],
      ['"0, Infinity"', 'needs two or three numbers, such as 0, 0'],
      ['hello', 'needs two or three numbers, such as 0, 0'],
    ];
    for (const [value, snippet] of cases)
      expect(run([...MESH_FACES, set('$Selected.Faces(0).UVs(0)', value)]), value).toContain(snippet);
  });

  it('says how many corners a whole Face.UVs write needs when given one pair', () => {
    expect(run([...MESH_FACES, set('$Selected.Faces(0).UVs', '0.2, 0.4')])).toContain(
      'Face.UVs needs 4 corners, not 1',
    );
  });
});

describe('Set a FaceCorner.UV and a Position from the same vector reader', () => {
  it('sets FaceCorner.UV from two numbers, and still from three with Z ignored', () => {
    const mesh = [
      line('mesh_from_solids'),
      CUBE,
      END,
      line('select_objects'),
      set('Corners', '[$Selected.Objects(0).Faces(0).FaceCorners]'),
    ];
    expect(run([...mesh, set('Corners.UV(1)', '0.25, 0.75'), echo('[Corners(1).UV]')])).toEqual(['[0.25, 0.75, 0]']);
    expect(run([...mesh, set('Corners.UV(1)', '0.25, 0.75, 9'), echo('[Corners(1).UV]')])).toEqual(['[0.25, 0.75, 0]']);
  });

  it('sets Positions(0) from two or three numbers, spaces, negatives, a variable and text', () => {
    const moved = (lines: SolidScriptLine[], shown: string): void => {
      expect(
        run([...VERTICES, set('Box', '[$Selected.Objects(0)]'), ...lines, echo('[Box.Vertices.Positions]')]),
      ).toEqual([expect.stringContaining(shown)]);
    };
    moved([set('$Selected.Vertices.Positions(0)', '1, 2, 3')], '[1, 2, 3]');
    moved([set('$Selected.Vertices.Positions(0)', '  -1 ,  4  ')], '[-1, 4, 0]');
    moved([set('P', '5, -2, 1'), set('$Selected.Vertices.Positions(0)', '[P]')], '[5, -2, 1]');
    moved([set('T', '"0.5, 0.25, -1"'), set('$Selected.Vertices.Positions(0)', '[T]')], '[0.5, 0.25, -1]');
  });

  it('stops when Positions(0) is not a vector, or the number is past the end, and leaves Normals read-only', () => {
    expect(run([...VERTICES, set('$Selected.Vertices.Positions(0)', '1')])).toContain('Position needs a vector');
    expect(run([...VERTICES, set('$Selected.Vertices.Positions(0)', '"NaN, 0, 0"')])).toContain(
      'Position needs a vector',
    );
    expect(run([...VERTICES, set('$Selected.Vertices.Positions(99)', '0, 0, 0')])).toContain('past the end');
    expect(run([...VERTICES, set('$Selected.Vertices.Normals(0)', '0, 1, 0')])).toMatch(/can only be read|has no \./);
  });
});

describe('UV and written-vector readers', () => {
  it('reads two or three numbers, text, brackets, spaces and a one-item list as one UV', () => {
    const cases: [unknown, [number, number]][] = [
      [
        [0.2, 0.4],
        [0.2, 0.4],
      ],
      [
        [0.2, 0.4, 0.5],
        [0.2, 0.4],
      ],
      ['0.2, 0.4', [0.2, 0.4]],
      ['  -0.2 , 0.4  ', [-0.2, 0.4]],
      ['[0.2, 0.4, 9]', [0.2, 0.4]],
      [[[0.2, 0.4]], [0.2, 0.4]],
    ];
    for (const [value, uv] of cases) expect(solidScriptUvPair(value as never), String(value)).toEqual(uv);
  });

  it('rejects a wrong count, empty text, NaN and Infinity', () => {
    for (const value of [0.2, [0.2], [0.2, 0.4, 0.5, 0.6], '', 'NaN, 0', 'Infinity, 1', '0, Infinity', 'hello', []])
      expect(solidScriptUvPair(value as never), String(value)).toBeUndefined();
  });

  it('treats a lone pair as one Face.UVs item, and still reads a list of pairs', () => {
    expect(solidScriptUvsFromValue([0.2, 0.4])).toEqual([[0.2, 0.4]]);
    expect(solidScriptUvsFromValue('0.2, 0.4, 0.5')).toEqual([[0.2, 0.4]]);
    expect(
      solidScriptUvsFromValue([
        [0, 0],
        [1, 0, 0],
      ]),
    ).toEqual([
      [0, 0],
      [1, 0],
    ]);
    expect(() => solidScriptUvsFromValue([[0, 0], 'nope'])).toThrow(/item 1 needs two or three numbers, such as 0, 0/);
  });

  it('reads the same written forms as a position vector, with Z 0 when left off', () => {
    expect(solidScriptVectorReadWritten([1, 2])).toEqual([1, 2, 0]);
    expect(solidScriptVectorReadWritten('  1 , 2 , 3  ')).toEqual([1, 2, 3]);
    expect(solidScriptVectorReadWritten('[1, 2]')).toEqual([1, 2, 0]);
    expect(solidScriptVectorReadWritten('NaN, 0, 0')).toBeUndefined();
    expect(solidScriptVectorReadWritten('1, 2, 3, 4')).toBeUndefined();
  });
});
