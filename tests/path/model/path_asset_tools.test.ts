import { describe, expect, it } from 'vitest';
import {
  PATH_ASSET_MAX_POINTS,
  PATH_ASSET_TILT_LIMIT,
  pathAssetDecode,
  pathAssetEncode,
  type PathAsset,
} from '@/path/model/path_asset.js';
import {
  pathAssetPointAddAfter,
  pathAssetReverse,
  pathAssetStretchesAround,
  pathAssetTiltsSet,
  pathAssetTiltsTurn,
} from '@/path/model/path_asset_tools.js';
import { pathAssetStretchWalks } from '@/path/model/path_asset_script.js';
import { pathAssetPointInsert, pathAssetPointRemove } from '@/path/model/path_asset_edit.js';

/** An open path with one stretch of every kind but Smooth. */
const MIXED: PathAsset = {
  points: [
    [0, 0, 0],
    [2, 0, 0],
    [4, 1, 0],
    [6, 1, 2],
    [6, 0, 6],
  ],
  segments: [
    { kind: 'Straight' },
    { kind: 'Bezier', out: [1, 0, 0], in: [-1, 1, 0] },
    { kind: 'Quadratic', control: [0, 2, 0] },
    { kind: 'Arc', degrees: 120, axis: [1, 0, 0] },
  ],
  closed: false,
  tilts: [0, 30, -45, 720, 0],
};

/** A closed square. */
const SQUARE: PathAsset = {
  points: [
    [0, 0, 0],
    [2, 0, 0],
    [2, 0, 2],
    [0, 0, 2],
  ],
  segments: [
    { kind: 'Straight' },
    { kind: 'Arc', degrees: 90, axis: [0, 1, 0] },
    { kind: 'Straight' },
    { kind: 'Smooth' },
  ],
  closed: true,
};

/**
 * Returns every drawn point of a path in order, start to end.
 *
 * @param path Path.
 * @returns Points rounded past noise.
 */
function drawn(path: PathAsset): number[][] {
  const walks = pathAssetStretchWalks(path);
  return walks
    .flatMap((walk, index) => (index === 0 ? walk : walk.slice(1)))
    .map((p) => p.map((v) => Math.round(v * 1e6) / 1e6 + 0));
}

describe('reversing a path', () => {
  it('runs an open path the other way along the same line', () => {
    expect(drawn(pathAssetReverse(MIXED))).toEqual(drawn(MIXED).reverse());
  });

  it('runs a closed path the other way, keeping its first point', () => {
    const reversed = pathAssetReverse(SQUARE);
    expect(reversed.points[0]).toEqual(SQUARE.points[0]);
    expect(reversed.points[1]).toEqual(SQUARE.points[3]);
    expect(reversed.closed).toBe(true);
    const forward = drawn(SQUARE).slice(0, -1);
    const backward = drawn(reversed).slice(0, -1);
    expect(backward.map((p) => p.join()).sort()).toEqual(forward.map((p) => p.join()).sort());
  });

  it('swaps Bezier handles, turns an Arc the other way and every twist the other way', () => {
    const reversed = pathAssetReverse(MIXED);
    expect(reversed.segments[0]).toEqual({ kind: 'Arc', degrees: -120, axis: [1, 0, 0] });
    expect(reversed.segments[2]).toEqual({ kind: 'Bezier', out: [-1, 1, 0], in: [1, 0, 0] });
    expect(reversed.tilts).toEqual([0, -720, 45, -30, 0]);
    expect(Object.is(reversed.tilts?.[0], -0)).toBe(false);
  });

  it('gives back the path it started with when reversed twice', () => {
    expect(pathAssetReverse(pathAssetReverse(MIXED))).toEqual(MIXED);
    expect(pathAssetReverse(pathAssetReverse(SQUARE))).toEqual(SQUARE);
  });

  it('keeps a path without twists without them', () => {
    expect(pathAssetEncode(pathAssetReverse(SQUARE))).not.toContain('tilts');
  });
});

describe('adding a point after another', () => {
  it('carries on past the end of an open path as far and the same way as the last stretch', () => {
    const added = pathAssetPointAddAfter(MIXED, 4);
    expect(added?.added).toBe(5);
    expect(added?.path.points[5]).toEqual([6, -1, 10]);
    expect(added?.path.segments.at(-1)).toEqual({ kind: 'Straight' });
    expect(added?.path.tilts?.[5]).toBe(0);
  });

  it('cuts the stretch leaving a middle point in half', () => {
    const added = pathAssetPointAddAfter(MIXED, 0);
    expect(added?.path.points[1]).toEqual([1, 0, 0]);
    expect(added?.path.tilts?.slice(0, 3)).toEqual([0, 15, 30]);
  });

  it('cuts the closing stretch after the last point of a closed path', () => {
    const added = pathAssetPointAddAfter(SQUARE, 3);
    expect(added?.added).toBe(4);
    expect(added?.path.points).toHaveLength(5);
    expect(added?.path.closed).toBe(true);
  });

  it('adds nothing after a point that does not exist or to a full path', () => {
    expect(pathAssetPointAddAfter(MIXED, 5)).toBeNull();
    expect(pathAssetPointAddAfter(MIXED, -1)).toBeNull();
    const full: PathAsset = {
      points: Array.from({ length: PATH_ASSET_MAX_POINTS }, (_, index) => [index, 0, 0] as const),
      segments: Array.from({ length: PATH_ASSET_MAX_POINTS - 1 }, () => ({ kind: 'Straight' as const })),
      closed: false,
    };
    expect(pathAssetPointAddAfter(full, 0)).toBeNull();
  });
});

describe('twisting points', () => {
  it('sets and turns the twist of the chosen points only', () => {
    const set = pathAssetTiltsSet(SQUARE, [1, 2], 90);
    expect(set.tilts).toEqual([0, 90, 90, 0]);
    expect(pathAssetTiltsTurn(set, [2, 3], -135).tilts).toEqual([0, 90, -45, -135]);
  });

  it('keeps twists within ten turns either way', () => {
    expect(pathAssetTiltsSet(SQUARE, [0], 99999).tilts?.[0]).toBe(PATH_ASSET_TILT_LIMIT);
    expect(pathAssetTiltsTurn(pathAssetTiltsSet(SQUARE, [0], -3590), [0], -90).tilts?.[0]).toBe(-PATH_ASSET_TILT_LIMIT);
  });

  it('treats a twist that is not a number as none', () => {
    expect(pathAssetTiltsSet(SQUARE, [0], Number.NaN).tilts).toBeUndefined();
    expect(pathAssetTiltsSet(SQUARE, [0], Number.POSITIVE_INFINITY).tilts).toBeUndefined();
  });

  it('drops the twists once none is left, so the path is stored as one without them', () => {
    const untwisted = pathAssetTiltsSet(pathAssetTiltsSet(SQUARE, [1], 45), [1], 0);
    expect(pathAssetEncode(untwisted)).toBe(pathAssetEncode(SQUARE));
  });

  it('keeps tenths of a degree and drops floating-point noise', () => {
    expect(pathAssetTiltsTurn(pathAssetTiltsSet(SQUARE, [0], 0.1), [0], 0.2).tilts?.[0]).toBe(0.3);
  });

  it('ignores points that do not exist', () => {
    expect(pathAssetTiltsSet(SQUARE, [9, -1], 45)).toEqual(SQUARE);
  });
});

describe('twists through other edits', () => {
  it('reads twists back from stored text, one per point, within the limit', () => {
    const text = JSON.stringify({ ...SQUARE, tilts: [10, 'x', 1e9] });
    expect(pathAssetDecode(text)?.tilts).toEqual([10, 0, PATH_ASSET_TILT_LIMIT, 0]);
    expect(pathAssetDecode(JSON.stringify({ ...SQUARE, tilts: 'nope' }))?.tilts).toBeUndefined();
    expect(pathAssetDecode(JSON.stringify({ ...SQUARE, tilts: [0, 0] }))).toEqual(SQUARE);
  });

  it('stores a path without twists exactly as before', () => {
    expect(pathAssetEncode(pathAssetDecode(pathAssetEncode(SQUARE))!)).toBe(JSON.stringify(SQUARE));
  });

  it('keeps each point its twist when points are added or removed', () => {
    const removed = pathAssetPointRemove(MIXED, 1);
    expect(removed?.tilts).toEqual([0, -45, 720, 0]);
    expect(pathAssetPointInsert(MIXED, 4, [9, 9, 9]).tilts).toEqual([0, 30, -45, 720, 0, 0]);
    expect(pathAssetPointInsert(MIXED, 2, [5, 1, 1]).tilts).toEqual([0, 30, -45, 337.5, 720, 0]);
    expect(pathAssetPointInsert(MIXED, 2, [5, 1, 1], 12).tilts?.[3]).toBe(12);
  });
});

describe('stretches around points', () => {
  it('gives the stretches coming into and leaving the points', () => {
    expect(pathAssetStretchesAround(MIXED, [2])).toEqual([1, 2]);
    expect(pathAssetStretchesAround(MIXED, [0, 4])).toEqual([0, 3]);
    expect(pathAssetStretchesAround(SQUARE, [0])).toEqual([0, 3]);
    expect(pathAssetStretchesAround(SQUARE, [])).toEqual([]);
  });
});
