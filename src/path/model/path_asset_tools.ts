import {
  PATH_ASSET_MAX_POINTS,
  pathAssetFromData,
  pathAssetTilt,
  pathAssetTiltClamp,
  type PathAsset,
  type PathAssetSegment,
} from './path_asset.js';
import { pathAssetPointInsert } from './path_asset_edit.js';
import { pathAssetSplitTidy, pathAssetStretchSplit } from './path_asset_split.js';

/**
 * Runs a path the other way: the same line, its points in reverse order. A
 * closed path keeps its first point. Bezier handles swap ends, an Arc turns the
 * other way about its axis, and each twist turns the other way, so a sweep
 * along it keeps its shape.
 *
 * @param path Path.
 * @returns Reversed path.
 */
export function pathAssetReverse(path: PathAsset): PathAsset {
  const { pointOf, stretchOf } = pathAssetReverseIndices(path);
  const points = path.points.map((_, index) => path.points[pointOf(index)]!);
  const segments = path.segments.map((_, index) => pathAssetSegmentReversed(path.segments[stretchOf(index)]!));
  const tilts = path.points.map((_, index) => -pathAssetTilt(path, pointOf(index)) + 0);
  return pathAssetFromData({ points, segments, closed: path.closed, tilts }) ?? path;
}

/**
 * Returns where each point and stretch of a path goes when it is reversed; each
 * works both ways, so it also tells where one came from.
 *
 * @param path Path.
 * @returns Index of a point, and of a stretch, in the reversed path.
 */
export function pathAssetReverseIndices(path: PathAsset): {
  pointOf: (index: number) => number;
  stretchOf: (index: number) => number;
} {
  const count = path.points.length;
  return {
    pointOf: (index) => (path.closed ? (count - index) % count : count - 1 - index),
    stretchOf: (index) => (path.closed ? (2 * count - index - 1) % count : count - 2 - index),
  };
}

/**
 * Returns a stretch as it runs the other way.
 *
 * @param segment Stretch.
 * @returns Reversed stretch.
 */
function pathAssetSegmentReversed(segment: PathAssetSegment): PathAssetSegment {
  if (segment.kind === 'Bezier') return { kind: 'Bezier', out: segment.in ?? [0, 0, 0], in: segment.out ?? [0, 0, 0] };
  if (segment.kind === 'Arc') return { ...segment, degrees: -(segment.degrees ?? 90) };
  return segment;
}

/**
 * Adds a point after another: past the end of an open path it carries on as far
 * and the same way as the last stretch, and elsewhere it cuts the stretch that
 * leaves the point in half, keeping its shape.
 *
 * @param path Path.
 * @param after Index of the point the new one follows.
 * @returns Changed path and the index of the new point, or null when the path
 *   has the most points or no such point.
 */
export function pathAssetPointAddAfter(path: PathAsset, after: number): { path: PathAsset; added: number } | null {
  const count = path.points.length;
  if (count >= PATH_ASSET_MAX_POINTS || after < 0 || after >= count) return null;
  if (path.closed || after < count - 1) return { path: pathAssetStretchSplit(path, after, 0.5), added: after + 1 };
  const last = path.points[after]!;
  const before = path.points[after - 1]!;
  const point = pathAssetSplitTidy(last.map((value, axis) => 2 * value - (before[axis] ?? value)));
  return { path: pathAssetPointInsert(path, after, point), added: after + 1 };
}

/**
 * Sets the twist of some points, kept within the limit.
 *
 * @param path Path.
 * @param indices Point indices.
 * @param degrees Twist in degrees.
 * @returns Changed path.
 */
export function pathAssetTiltsSet(path: PathAsset, indices: readonly number[], degrees: number): PathAsset {
  return pathAssetTiltsChange(path, indices, () => degrees);
}

/**
 * Turns the twist of some points further by an angle, kept within the limit.
 *
 * @param path Path.
 * @param indices Point indices.
 * @param degrees Angle to add, in degrees.
 * @returns Changed path.
 */
export function pathAssetTiltsTurn(path: PathAsset, indices: readonly number[], degrees: number): PathAsset {
  return pathAssetTiltsChange(path, indices, (tilt) => tilt + degrees);
}

/**
 * Changes the twist of some points.
 *
 * @param path Path.
 * @param indices Point indices.
 * @param change Gives a point's new twist from its twist now.
 * @returns Changed path.
 */
function pathAssetTiltsChange(
  path: PathAsset,
  indices: readonly number[],
  change: (tilt: number) => number,
): PathAsset {
  const chosen = new Set(indices);
  const tilts = path.points.map((_, index) => {
    const tilt = pathAssetTilt(path, index);
    return chosen.has(index) ? pathAssetTiltClamp(Math.round(change(tilt) * 1000) / 1000) : tilt;
  });
  return pathAssetFromData({ ...path, tilts }) ?? path;
}

/**
 * Returns the stretches that touch some points: the one leaving each and the
 * one coming into it.
 *
 * @param path Path.
 * @param points Point indices.
 * @returns Stretch indices, in order.
 */
export function pathAssetStretchesAround(path: PathAsset, points: readonly number[]): number[] {
  const count = path.points.length;
  const around = points.flatMap((point) => [point, path.closed ? (point - 1 + count) % count : point - 1]);
  return [...new Set(around)].filter((index) => index >= 0 && index < path.segments.length).sort((a, b) => a - b);
}
