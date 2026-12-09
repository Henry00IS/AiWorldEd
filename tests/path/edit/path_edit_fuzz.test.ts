import { describe, expect, it } from 'vitest';
import {
  pathEditAdd,
  pathEditClosedToggle,
  pathEditDelete,
  pathEditKind,
  pathEditReverse,
  pathEditSubdivide,
  pathEditTwist,
  pathEditTwistReset,
  type PathEditOutcome,
  type PathEditPicked,
} from '@/path/edit/path_edit_actions.js';
import {
  PATH_ASSET_DEFAULT,
  PATH_ASSET_MAX_POINTS,
  PATH_ASSET_SEGMENT_KINDS,
  PATH_ASSET_TILT_LIMIT,
  pathAssetFromData,
  pathAssetStretchCount,
  type PathAsset,
} from '@/path/model/path_asset.js';
import { pathAssetHandleSet, pathAssetPointInsert, pathAssetPointMove } from '@/path/model/path_asset_edit.js';
import { pathAssetTwistSize, pathAssetTwistView } from '@/path/model/path_asset_twist_view.js';

/**
 * Returns a deterministic random number generator.
 *
 * @param seed Seed.
 * @returns Function giving numbers from 0 up to 1.
 */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Picks some points and stretches, some of which may no longer exist, as a
 * stale selection does.
 *
 * @param path Path.
 * @param next Random numbers.
 * @returns Picked.
 */
function picked(path: PathAsset, next: () => number): PathEditPicked {
  const some = (count: number): number[] =>
    [...new Set(Array.from({ length: Math.floor(next() * 4) }, () => Math.floor(next() * (count + 2))))].sort(
      (a, b) => a - b,
    );
  return { points: some(path.points.length), segments: some(path.segments.length) };
}

/**
 * Applies one random tool to a path.
 *
 * @param path Path.
 * @param next Random numbers.
 * @returns Outcome path, or the same path when the tool did nothing.
 */
function step(path: PathAsset, next: () => number): PathAsset {
  const pick = picked(path, next);
  const kind = PATH_ASSET_SEGMENT_KINDS[Math.floor(next() * PATH_ASSET_SEGMENT_KINDS.length)]!;
  const actions: (() => PathEditOutcome | null)[] = [
    () => pathEditAdd(path, pick),
    () => pathEditSubdivide(path, pick),
    () => pathEditDelete(path, pick),
    () => pathEditKind(path, pick, kind),
    () => pathEditClosedToggle(path, pick),
    () => pathEditReverse(path, pick),
    () => pathEditTwist(path, pick, [45, -45, 15, -15, 3600, -3600][Math.floor(next() * 6)]!),
    () => pathEditTwistReset(path, pick),
  ];
  const outcome = actions[Math.floor(next() * actions.length)]!();
  if (outcome) return outcome.path;
  const index = Math.floor(next() * path.points.length);
  const where: [number, number, number] = [next() * 8 - 4, next() * 8 - 4, next() * 8 - 4];
  const moves = [
    () => pathAssetPointMove(path, index, where),
    () => pathAssetPointInsert(path, index, where),
    () => pathAssetHandleSet(path, Math.floor(next() * path.segments.length), next() < 0.5 ? 'out' : 'in', where),
  ];
  return moves[Math.floor(next() * moves.length)]!();
}

/**
 * Checks the invariants every stored path keeps.
 *
 * @param path Path.
 */
function expectValid(path: PathAsset): void {
  expect(path.points.length).toBeGreaterThanOrEqual(2);
  expect(path.points.length).toBeLessThanOrEqual(PATH_ASSET_MAX_POINTS);
  expect(path.segments).toHaveLength(pathAssetStretchCount(path.points.length, path.closed));
  if (path.closed) expect(path.points.length).toBeGreaterThan(2);
  if (path.tilts) {
    expect(path.tilts).toHaveLength(path.points.length);
    expect(path.tilts.every((tilt) => Math.abs(tilt) <= PATH_ASSET_TILT_LIMIT && Number.isFinite(tilt))).toBe(true);
    expect(path.tilts.some((tilt) => tilt !== 0)).toBe(true);
  }
  expect(JSON.stringify(path)).not.toMatch(/null|NaN|Infinity/);
  expect(pathAssetFromData(JSON.parse(JSON.stringify(path)))).toEqual(path);
}

describe('path tools keep every path valid', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('over 300 random steps from seed %d', (seed) => {
    const next = random(seed);
    let path: PathAsset = PATH_ASSET_DEFAULT;
    for (let count = 0; count < 300; count++) {
      path = step(path, next);
      expectValid(path);
    }
  });

  it('draws the twist of every path it makes without a point that is not finite', () => {
    const next = random(99);
    let path: PathAsset = PATH_ASSET_DEFAULT;
    for (let count = 0; count < 120; count++) {
      path = step(path, next);
      const view = pathAssetTwistView(path, pathAssetTwistSize(path));
      const all = [...view.ups.flatMap((up) => [up.from, up.to, up.axis]), ...view.coils.flatMap((c) => c.points)];
      expect(all.every((point) => [point.x, point.y, point.z].every(Number.isFinite))).toBe(true);
    }
  });
});
