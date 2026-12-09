import { describe, expect, it } from 'vitest';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import { solidScriptGeometryLeaves } from '@/solid_script/language/solid_script_geometry.js';

/**
 * Runs a picked cube and the given lines, and gives the centers of the solids
 * built, rounded.
 *
 * @param lines Lines after the cube.
 * @returns Centers, or the error.
 */
function centers(...lines: SolidScriptLine[]): number[][] | string {
  const result = solidScriptProgramRun(
    solidScriptDocumentCreate([{ command: 'cube' }, { command: 'select_objects' }, ...lines]),
  );
  if (result.error) return result.error.message;
  return solidScriptGeometryLeaves(result.shapes).map((leaf) => {
    const points = leaf.kind === 'solid' ? (leaf.points ?? []) : leaf.points;
    const sum = points.reduce((acc, point) => acc.add(point.clone()), points[0]!.clone().multiplyScalar(0));
    return sum
      .divideScalar(points.length)
      .toArray()
      .map((value) => Math.round(value * 1000) / 1000 + 0);
  });
}

describe('Array', () => {
  it('makes Count objects in a Line, each Offset further', () => {
    expect(centers({ command: 'array_in_line', values: { count: '3', offset: '2, 0, 0' } })).toEqual([
      [0, 0, 0],
      [2, 0, 0],
      [4, 0, 0],
    ]);
  });

  it('spreads them around a Circle, a full turn by default', () => {
    expect(
      centers(
        { command: 'move_by', values: { by: '2, 0, 0' } },
        { command: 'array_in_circle', values: { count: '4' } },
      ),
    ).toEqual([
      [2, 0, 0],
      [0, 0, -2],
      [-2, 0, 0],
      [0, 0, 2],
    ]);
  });

  it('places them evenly along a Path, the first at its start', () => {
    expect(centers({ command: 'array_along_path', values: { count: '3', path: '[0, 0, 0], [4, 0, 0]' } })).toEqual([
      [0, 0, 0],
      [2, 0, 0],
      [4, 0, 0],
    ]);
  });

  it('puts the centre of an object that sits off the Path on the Path too', () => {
    const moved = { command: 'move_by', values: { by: '3, 1, -2' } };
    expect(
      centers(moved, { command: 'array_along_path', values: { count: '3', path: '[0, 0, 0], [4, 0, 0]' } }),
    ).toEqual([
      [0, 0, 0],
      [2, 0, 0],
      [4, 0, 0],
    ]);
  });

  it('puts a single object on the start of the Path', () => {
    const along = { command: 'array_along_path', values: { count: '1', path: '[1, 2, 3], [4, 2, 3]' } };
    expect(centers(along)).toEqual([[1, 2, 3]]);
  });

  it('spreads them evenly around a closed Path without doubling the start', () => {
    const lines: SolidScriptLine[] = [
      { command: 'path_from_points', values: { points: '[0, 0, 0], [2, 0, 0], [2, 0, -2], [0, 0, -2]', into: 'P' } },
      { command: 'set_path_closed', values: { path: '[P]', closed: 'Yes', into: 'P' } },
      { command: 'cube' },
      { command: 'select_objects' },
      { command: 'array_along_path', values: { count: '4', path: '[P]', align: 'Yes' } },
    ];
    const result = solidScriptProgramRun(solidScriptDocumentCreate(lines));
    expect(result.error).toBeNull();
    const found = solidScriptGeometryLeaves(result.shapes).map((leaf) =>
      leaf.points
        .reduce((acc, point) => acc.add(point), leaf.points[0]!.clone().multiplyScalar(0))
        .divideScalar(leaf.points.length)
        .toArray()
        .map((value) => Math.round(value * 1000) / 1000 + 0),
    );
    expect(found).toEqual([
      [0, 0, 0],
      [2, 0, 0],
      [2, 0, -2],
      [0, 0, -2],
    ]);
    expect(found.flat().every(Number.isFinite)).toBe(true);
  });

  it('with Into lists the moved original first, then the copies', () => {
    const result = solidScriptProgramRun(
      solidScriptDocumentCreate([
        { command: 'cube' },
        { command: 'select_objects' },
        { command: 'array_along_path', values: { count: '3', path: '[1, 0, 0], [5, 0, 0]', into: 'Copies' } },
        { command: 'echo', values: { value: '[Copies.Count]' } },
      ]),
    );
    expect(result.error).toBeNull();
    expect(result.messages).toEqual(['3']);
  });

  it('Into keeps only the new copies, out of the world until Output', () => {
    const result = solidScriptProgramRun(
      solidScriptDocumentCreate([
        { command: 'cube' },
        { command: 'select_objects' },
        { command: 'array_in_line', values: { count: '3', into: 'Copies' } },
        { command: 'echo', values: { value: '[Copies.Count]' } },
      ]),
    );
    expect(result.error).toBeNull();
    expect(result.messages).toEqual(['2']);
    expect(solidScriptGeometryLeaves(result.shapes)).toHaveLength(1);
  });
});
