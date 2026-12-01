import { describe, expect, it } from 'vitest';
import { pathAssetEncode, type PathAsset } from '@/path/model/path_asset.js';
import { pathAssetScriptPath } from '@/path/model/path_asset_script.js';
import { PATH_ASSET_TWIST_STEP_DEGREES } from '@/path/model/path_asset_script_twist.js';
import { pathAssetTwistView } from '@/path/model/path_asset_twist_view.js';
import { solidScriptPathSample, solidScriptPathSampleTilts } from '@/solid_script/language/solid_script_path_model.js';
import { solidScriptDocumentCreate } from '@/solid_script/document/solid_script_document.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';

/** A straight two metre path along X. */
const LINE: PathAsset = {
  points: [
    [0, 0, 0],
    [2, 0, 0],
  ],
  segments: [{ kind: 'Straight' }],
  closed: false,
};

/**
 * Returns the biggest change of twist between neighbouring drawn points.
 *
 * @param tilts Drawn twists.
 * @returns Degrees.
 */
function biggestStep(tilts: readonly number[]): number {
  return Math.max(0, ...tilts.slice(1).map((tilt, index) => Math.abs(tilt - tilts[index]!)));
}

/**
 * Runs a script whose Path input is the path given, then prints what Echo
 * reads.
 *
 * @param path Path of the input.
 * @param echo What to print.
 * @returns Printed text, or the error.
 */
function ran(path: PathAsset, echo: string): string {
  const document = solidScriptDocumentCreate([
    { command: 'input', values: { name: 'Rail', type: 'Path' } },
    {
      command: 'sweep_along_path',
      values: { path: '[Rail]', profile: '[-0.5, 0, 0], [0.5, 0, 0], [0.5, 0.2, 0], [-0.5, 0.2, 0]', mesh: 'Yes' },
    },
    { command: 'select_objects', values: { into: 'O' } },
    { command: 'echo', values: { value: echo } },
  ]);
  const result = solidScriptProgramRun(document, { inputs: { Rail: pathAssetEncode(path) } });
  return result.error?.message ?? result.messages[0] ?? '';
}

describe('a twisted path as a script reads it', () => {
  it('reads a path without twists exactly as before', () => {
    const script = pathAssetScriptPath(LINE);
    expect(script).toEqual({ points: LINE.points, segments: [{ kind: 'line' }], closed: false });
  });

  it('keeps the twist of each point', () => {
    expect(pathAssetScriptPath({ ...LINE, tilts: [0, 10] }).tilts).toEqual([0, 10]);
  });

  it('keeps a straight stretch that twists little straight', () => {
    const segments = pathAssetScriptPath({ ...LINE, tilts: [0, PATH_ASSET_TWIST_STEP_DEGREES] }).segments;
    expect(segments).toEqual([{ kind: 'line' }]);
  });

  it('draws a straight stretch that twists a long way in enough steps, still as a straight line', () => {
    const script = pathAssetScriptPath({ ...LINE, tilts: [0, 720] });
    expect(script.points).toHaveLength(2);
    const sampled = solidScriptPathSample(script);
    expect(sampled.length).toBeGreaterThanOrEqual(720 / PATH_ASSET_TWIST_STEP_DEGREES);
    expect(sampled.every((point) => Math.abs(point[1]!) < 1e-9 && Math.abs(point[2]!) < 1e-9)).toBe(true);
    expect(biggestStep(solidScriptPathSampleTilts(script))).toBeLessThanOrEqual(PATH_ASSET_TWIST_STEP_DEGREES);
  });

  it('draws a curved stretch in at least its own steps, more when it twists further', () => {
    const curve: PathAsset = { ...LINE, segments: [{ kind: 'Bezier', out: [0.5, 1, 0], in: [-0.5, 1, 0] }] };
    const slight = pathAssetScriptPath({ ...curve, tilts: [0, 30] }).segments[0];
    const far = pathAssetScriptPath({ ...curve, tilts: [0, 1800] }).segments[0];
    expect(slight?.kind === 'bezier' && slight.resolution).toBe(12);
    expect(far?.kind === 'bezier' && far.resolution).toBe(1800 / PATH_ASSET_TWIST_STEP_DEGREES);
  });

  it('blends the twist evenly round an Arc', () => {
    const arc: PathAsset = { ...LINE, segments: [{ kind: 'Arc', degrees: 90, axis: [0, 1, 0] }], tilts: [0, 90] };
    const tilts = pathAssetScriptPath(arc).tilts ?? [];
    expect(tilts[0]).toBe(0);
    expect(tilts.at(-1)).toBe(90);
    const steps = tilts.slice(1).map((tilt, index) => tilt - tilts[index]!);
    expect(steps.every((step) => Math.abs(step - steps[0]!) < 1e-9)).toBe(true);
  });

  it('twists the stretch that closes a closed path toward the first point', () => {
    const loop: PathAsset = {
      points: [
        [0, 0, 0],
        [2, 0, 0],
        [2, 0, 2],
      ],
      segments: [{ kind: 'Straight' }, { kind: 'Straight' }, { kind: 'Straight' }],
      closed: true,
      tilts: [0, 0, 360],
    };
    const segments = pathAssetScriptPath(loop).segments;
    expect(segments[2]?.kind === 'bezier' && segments[2].resolution).toBe(360 / PATH_ASSET_TWIST_STEP_DEGREES);
    expect(segments[0]).toEqual({ kind: 'line' });
  });

  it('turns a sweep along a Path input by its twist', () => {
    expect(ran(LINE, '[O.Size]')).toBe('[2, 0.2, 1]');
    expect(ran({ ...LINE, tilts: [90, 90] }, '[O.Size]')).toBe('[2, 1, 0.2]');
    expect(ran({ ...LINE, tilts: [0, 90] }, '[Rail.Tilts]')).toMatch(/^\[0, .*90\]$/);
  });

  it('turns a sweep the way its up lines show', () => {
    const shown = pathAssetTwistView({ ...LINE, tilts: [90, 90] }, 1).ups[0]!;
    const up = shown.to.clone().sub(shown.from);
    expect(up.z).toBeCloseTo(1);
    expect(ran({ ...LINE, tilts: [90, 90] }, '[O.Center]')).toBe('[1, 0, 0.1]');
    expect(ran(LINE, '[O.Center]')).toBe('[1, 0.1, 0]');
  });
});
