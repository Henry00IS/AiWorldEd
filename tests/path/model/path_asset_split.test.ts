import { describe, expect, it } from 'vitest';
import { PATH_ASSET_MAX_POINTS, pathAssetEncode, type PathAsset } from '@/path/model/path_asset.js';
import { pathAssetStretchSplit, pathAssetSubdivide } from '@/path/model/path_asset_split.js';
import { pathAssetScriptPath } from '@/path/model/path_asset_script.js';

/**
 * Builds an open path of three points whose second stretch is the one given.
 *
 * @param second Second stretch.
 * @returns Path.
 */
function bent(second: PathAsset['segments'][number]): PathAsset {
  return {
    points: [
      [0, 0, 0],
      [4, 0, 0],
      [4, 0, 4],
    ],
    segments: [{ kind: 'Straight' }, second],
    closed: false,
  };
}

/**
 * Returns the largest distance from any finely drawn point of one path to the
 * finely drawn line of another.
 *
 * @param path Path whose points are checked.
 * @param reference Path they should lie on.
 * @returns Largest distance in metres.
 */
function farthestOff(path: PathAsset, reference: PathAsset): number {
  const line = fineLine(reference, 4000);
  return Math.max(...fineLine(path, 40).map((point) => nearest(line, point)));
}

/**
 * Returns the distance from a point to the nearest of some points.
 *
 * @param line Points.
 * @param point Point.
 * @returns Distance.
 */
function nearest(line: readonly number[][], point: readonly number[]): number {
  return line.reduce(
    (least, each) => Math.min(least, Math.hypot(...each.map((value, axis) => value - point[axis]!))),
    Number.MAX_VALUE,
  );
}

/**
 * Draws a path as a script reads it, each curve in many steps.
 *
 * @param path Path.
 * @param steps Steps per stretch.
 * @returns Points.
 */
function fineLine(path: PathAsset, steps: number): number[][] {
  const script = pathAssetScriptPath(path);
  return script.segments.flatMap((segment, index) => {
    const [a, d] = [script.points[index]!, script.points[(index + 1) % script.points.length]!];
    const [b, c] = segment.kind === 'bezier' ? [segment.out, segment.in] : [a, d];
    const count = segment.kind === 'bezier' ? steps : Math.ceil(steps / 40);
    return Array.from({ length: count + 1 }, (_, step) => {
      const t = step / count;
      const w = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2, t ** 3];
      return a.map((_, axis) => w[0]! * a[axis]! + w[1]! * b[axis]! + w[2]! * c[axis]! + w[3]! * d[axis]!);
    });
  });
}

describe('cutting a stretch in two', () => {
  it('cuts a straight stretch at the part given', () => {
    const cut = pathAssetStretchSplit(bent({ kind: 'Straight' }), 0, 0.25);
    expect(cut.points).toEqual([
      [0, 0, 0],
      [1, 0, 0],
      [4, 0, 0],
      [4, 0, 4],
    ]);
    expect(cut.segments.map((each) => each.kind)).toEqual(['Straight', 'Straight', 'Straight']);
  });

  it('keeps the curve of a Bezier stretch exactly', () => {
    const path = bent({ kind: 'Bezier', out: [2, 0, -1], in: [1, 3, 0] });
    for (const part of [0.5, 0.2, 0.9]) {
      const cut = pathAssetStretchSplit(path, 1, part);
      expect(cut.segments.map((each) => each.kind)).toEqual(['Straight', 'Bezier', 'Bezier']);
      expect(farthestOff(cut, path)).toBeLessThan(1e-3);
    }
  });

  it('keeps the curve of a Quadratic stretch exactly, its controls stored from each new middle', () => {
    const path = bent({ kind: 'Quadratic', control: [2, 1, -2] });
    const cut = pathAssetStretchSplit(path, 1, 0.5);
    expect(cut.segments.map((each) => each.kind)).toEqual(['Straight', 'Quadratic', 'Quadratic']);
    expect(farthestOff(cut, path)).toBeLessThan(1e-3);
  });

  it('cuts an Arc into two arcs of the same circle', () => {
    const path = bent({ kind: 'Arc', degrees: 270, axis: [0, 1, 0] });
    const cut = pathAssetStretchSplit(path, 1, 0.5);
    expect(cut.segments.slice(1)).toEqual([
      { kind: 'Arc', degrees: 135, axis: [0, 1, 0] },
      { kind: 'Arc', degrees: 135, axis: [0, 1, 0] },
    ]);
    expect(farthestOff(cut, path)).toBeLessThan(1e-3);
  });

  it('turns a piece of an arc that would sweep less than a degree straight', () => {
    const cut = pathAssetStretchSplit(bent({ kind: 'Arc', degrees: -1.5, axis: [0, 1, 0] }), 1, 0.5);
    expect(cut.segments.slice(1)).toEqual([{ kind: 'Straight' }, { kind: 'Straight' }]);
  });

  it('puts the new point of a Smooth stretch on its rope, and both pieces stay Smooth', () => {
    const path: PathAsset = { ...bent({ kind: 'Smooth' }), segments: [{ kind: 'Smooth' }, { kind: 'Smooth' }] };
    const cut = pathAssetStretchSplit(path, 0, 0.5);
    expect(cut.segments.every((each) => each.kind === 'Smooth')).toBe(true);
    expect(nearest(fineLine(path, 4000), cut.points[1]!)).toBeLessThan(1e-3);
  });

  it('cuts the stretch that closes a closed path, adding the point at the end', () => {
    const square: PathAsset = {
      points: [
        [0, 0, 0],
        [2, 0, 0],
        [2, 0, 2],
        [0, 0, 2],
      ],
      segments: Array.from({ length: 4 }, () => ({ kind: 'Straight' as const })),
      closed: true,
    };
    const cut = pathAssetStretchSplit(square, 3, 0.5);
    expect(cut.points.at(-1)).toEqual([0, 0, 1]);
    expect(cut.segments).toHaveLength(5);
    expect(cut.closed).toBe(true);
  });

  it('blends the twist of the new point from the twists of the ends', () => {
    const cut = pathAssetStretchSplit({ ...bent({ kind: 'Straight' }), tilts: [0, 90, 0] }, 0, 0.25);
    expect(cut.tilts).toEqual([0, 22.5, 90, 0]);
  });

  it('adds no twists to a path that has none, so it is stored as before', () => {
    const cut = pathAssetStretchSplit(bent({ kind: 'Straight' }), 1, 0.5);
    expect('tilts' in cut).toBe(false);
    expect(pathAssetEncode(cut)).not.toContain('tilts');
  });

  it('leaves the path as it is for a part at or past an end, not a number, or a missing stretch', () => {
    const path = bent({ kind: 'Straight' });
    for (const part of [0, 1, -0.5, 1.5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(pathAssetStretchSplit(path, 0, part)).toBe(path);
    expect(pathAssetStretchSplit(path, 5, 0.5)).toBe(path);
    expect(pathAssetStretchSplit(path, -1, 0.5)).toBe(path);
  });

  it('leaves a path with the most points as it is', () => {
    const full: PathAsset = {
      points: Array.from({ length: PATH_ASSET_MAX_POINTS }, (_, index) => [index, 0, 0] as const),
      segments: Array.from({ length: PATH_ASSET_MAX_POINTS - 1 }, () => ({ kind: 'Straight' as const })),
      closed: false,
    };
    expect(pathAssetStretchSplit(full, 3, 0.5)).toBe(full);
  });

  it('never makes a number that is not finite, even for a stretch of no length', () => {
    const still: PathAsset = {
      points: [
        [1, 1, 1],
        [1, 1, 1],
        [2, 1, 1],
      ],
      segments: [
        { kind: 'Arc', degrees: 90, axis: [0, 1, 0] },
        { kind: 'Bezier', out: [0, 0, 0], in: [0, 0, 0] },
      ],
      closed: false,
    };
    const cut = pathAssetStretchSplit(pathAssetStretchSplit(still, 0, 0.5), 2, 0.5);
    expect(JSON.stringify(cut)).not.toMatch(/null|NaN|Infinity/);
    expect(cut.points).toHaveLength(5);
  });
});

describe('subdividing a path', () => {
  it('cuts every stretch in half when none is chosen and gives the new points', () => {
    const { path, added } = pathAssetSubdivide(bent({ kind: 'Arc', degrees: 90, axis: [0, 1, 0] }), []);
    expect(path.points).toHaveLength(5);
    expect(added).toEqual([1, 3]);
    expect(path.points[1]).toEqual([2, 0, 0]);
  });

  it('cuts only the chosen stretches, once each, ignoring ones that do not exist', () => {
    const { path, added } = pathAssetSubdivide(bent({ kind: 'Straight' }), [1, 1, 7, -2]);
    expect(path.points).toEqual([
      [0, 0, 0],
      [4, 0, 0],
      [4, 0, 2],
      [4, 0, 4],
    ]);
    expect(added).toEqual([2]);
  });

  it('keeps the shape of every curved stretch', () => {
    const path = bent({ kind: 'Bezier', out: [0, 2, 0], in: [0, 2, 0] });
    expect(farthestOff(pathAssetSubdivide(path, []).path, path)).toBeLessThan(1e-3);
  });

  it('cuts only as many stretches as there is room for points', () => {
    const almost: PathAsset = {
      points: Array.from({ length: PATH_ASSET_MAX_POINTS - 1 }, (_, index) => [index, 0, 0] as const),
      segments: Array.from({ length: PATH_ASSET_MAX_POINTS - 2 }, () => ({ kind: 'Straight' as const })),
      closed: false,
    };
    const { path, added } = pathAssetSubdivide(almost, [5, 9]);
    expect(path.points).toHaveLength(PATH_ASSET_MAX_POINTS);
    expect(added).toEqual([6]);
  });
});
