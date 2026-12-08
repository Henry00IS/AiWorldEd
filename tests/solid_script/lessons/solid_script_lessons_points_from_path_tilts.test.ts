import { describe, expect, it } from 'vitest';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import { solidScriptShapeLeavesPositive } from '@/solid_script/language/solid_script_shape.js';

/**
 * Makes a path of points into [R].
 *
 * @param points Points text.
 * @returns Line.
 */
function rail(points: string): SolidScriptLine {
  return { command: 'path_from_points', values: { points, into: 'R' } };
}

/**
 * Tilts the points of [R] by a formula of [$Index].
 *
 * @param formula Tilt per point.
 * @returns Line.
 */
function tilted(formula: string): SolidScriptLine {
  return { command: 'set_tilt', values: { path: '[R]', tilt: formula, into: 'R' } };
}

/**
 * Runs lines, then Points From Path over [R] and echoes [T], or the mistake.
 *
 * @param lines Lines that make [R].
 * @param extra Extra values of Points From Path.
 * @returns Echoed text.
 */
function tilts(lines: SolidScriptLine[], extra: Record<string, string> = {}): string {
  const values = { path: '[R]', count: '5', into: 'P', tilts: 'T', ...extra };
  const script: SolidScriptLine[] = [
    ...lines,
    { command: 'points_from_path', values },
    { command: 'echo', values: { value: '[T]' } },
  ];
  const result = solidScriptProgramRun(solidScriptDocumentCreate(script));
  return result.error?.message ?? result.messages[0] ?? '';
}

describe('Points From Path Tilts', () => {
  it('writes the tilt of the path at each point, blended by length', () => {
    expect(tilts([rail('[0, 0, 0], [1, 0, 0], [4, 0, 0]'), tilted('[=[$Index] * 90]')])).toBe('[0, 90, 120, 150, 180]');
  });

  it('reads tilts past a full turn as they are', () => {
    expect(tilts([rail('[0, 0, 0], [4, 0, 0]'), tilted('[=[$Index] * 720]')])).toBe('[0, 180, 360, 540, 720]');
  });

  it('writes 0 for a path without tilts and for a plain list of points', () => {
    expect(tilts([rail('[0, 0, 0], [4, 0, 0]')])).toBe('[0, 0, 0, 0, 0]');
    expect(tilts([], { path: '[0, 0, 0], [4, 0, 0]' })).toBe('[0, 0, 0, 0, 0]');
  });

  it('blends inside Bezier stretches', () => {
    const bezier = { command: 'set_path_type', values: { path: '[R]', type: 'Bezier', resolution: '4', into: 'R' } };
    expect(tilts([rail('[0, 0, 0], [4, 0, 0]'), bezier, tilted('[=[$Index] * 80]')], { count: '5' })).toBe(
      '[0, 20, 40, 60, 80]',
    );
  });

  it('gives a closed path the tilt of each of its points in order', () => {
    const closed = { command: 'set_path_closed', values: { path: '[R]', closed: 'Yes', into: 'R' } };
    const square = rail('[0, 0, 0], [2, 0, 0], [2, 0, 2], [0, 0, 2]');
    expect(tilts([square, closed, tilted('[=[$Index] * 90]')], { count: '4' })).toBe('[0, 90, 180, 270]');
  });

  it('writes none when Tilts is left off', () => {
    const values = { path: '[R]', count: '3', into: 'P' };
    const result = solidScriptProgramRun(
      solidScriptDocumentCreate([
        rail('[0, 0, 0], [4, 0, 0]'),
        tilted('90'),
        { command: 'points_from_path', values },
        { command: 'echo', values: { value: '[T]' } },
      ]),
    );
    expect(result.error?.message ?? '').toMatch(/T/);
  });

  it('stays finite for zero-length stretches', () => {
    const text = tilts([rail('[0, 0, 0], [0, 0, 0], [4, 0, 0], [4, 0, 0]'), tilted('[=[$Index] * 90]')], {
      count: '4',
    });
    expect(text).not.toMatch(/NaN|Infinity|line/);
    expect(JSON.parse(text).every(Number.isFinite)).toBe(true);
  });

  it('rolls each copy of Place At Points by it, turning toward the way it faces', () => {
    const beam: SolidScriptLine = { command: 'cube', values: { size: '0.5, 1, 4', anchor: 'Center, Center, Center' } };
    const place: SolidScriptLine = {
      command: 'place_at_points',
      values: { at: '[P]', forward: '[D]', rotation: '[=Vector(0, 0, [T([$Index])])]' },
    };
    const result = solidScriptProgramRun(
      solidScriptDocumentCreate([
        rail('[0, 0, 0], [8, 0, 0]'),
        tilted('[=[$Index] * 90]'),
        { command: 'points_from_path', values: { path: '[R]', count: '2', into: 'P', directions: 'D', tilts: 'T' } },
        place,
        beam,
        { command: 'end' },
      ]),
    );
    expect(result.error?.message ?? null).toBeNull();
    const boxes = result.shapes
      .flatMap(solidScriptShapeLeavesPositive)
      .flatMap((leaf) => (leaf.kind === 'solid' ? [leaf] : []))
      .map((solid) =>
        (['x', 'y', 'z'] as const).map((axis) => {
          const along = solid.points.map((point) => point[axis]);
          return Math.round((Math.max(...along) - Math.min(...along)) * 100) / 100;
        }),
      );
    expect(boxes).toEqual([
      [4, 1, 0.5],
      [4, 0.5, 1],
    ]);
  });
});
