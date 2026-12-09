import { pathAssetClosedSet, pathAssetPointsRemove, pathAssetSegmentKindSet } from '@/path/model/path_asset_edit.js';
import { pathAssetSubdivide } from '@/path/model/path_asset_split.js';
import {
  pathAssetPointAddAfter,
  pathAssetReverse,
  pathAssetReverseIndices,
  pathAssetStretchesAround,
  pathAssetTiltsSet,
  pathAssetTiltsTurn,
} from '@/path/model/path_asset_tools.js';
import type { PathAsset, PathAssetSegmentKind } from '@/path/model/path_asset.js';

/** Points and stretches picked on one path. */
export interface PathEditPicked {
  /** Point indices, in order. */
  points: readonly number[];
  /** Stretch indices, in order. */
  segments: readonly number[];
}

/** A path after a tool changed it, and what is picked on it afterwards. */
export interface PathEditOutcome extends PathEditPicked {
  /** Changed path. */
  path: PathAsset;
}

/**
 * Adds a point after the last picked point, or at the end of the path, and
 * picks it.
 *
 * @param path Path.
 * @param picked Picked now.
 * @returns Outcome, or null when the path has the most points.
 */
export function pathEditAdd(path: PathAsset, picked: PathEditPicked): PathEditOutcome | null {
  const after = picked.points.length > 0 ? Math.max(...picked.points) : path.points.length - 1;
  const added = pathAssetPointAddAfter(path, after);
  return added ? { path: added.path, points: [added.added], segments: [] } : null;
}

/**
 * Cuts the picked stretches in half, keeping the shape, and picks the new
 * points; with no stretch picked every stretch is cut.
 *
 * @param path Path.
 * @param picked Picked now.
 * @returns Outcome, or null when nothing could be cut.
 */
export function pathEditSubdivide(path: PathAsset, picked: PathEditPicked): PathEditOutcome | null {
  const cut = pathAssetSubdivide(path, pathEditStretchesBetween(path, picked));
  return cut.added.length > 0 ? { path: cut.path, points: cut.added, segments: [] } : null;
}

/**
 * Removes the picked points and picks the point after them.
 *
 * @param path Path.
 * @param picked Picked now.
 * @returns Outcome, or null with no point picked or fewer than two left.
 */
export function pathEditDelete(path: PathAsset, picked: PathEditPicked): PathEditOutcome | null {
  const removed = picked.points.length > 0 ? pathAssetPointsRemove(path, picked.points) : null;
  if (!removed) return null;
  return { path: removed, points: [Math.min(picked.points[0]!, removed.points.length - 1)], segments: [] };
}

/**
 * Gives the picked stretches, and the stretches on either side of each picked
 * point, a new kind; with nothing picked every stretch changes.
 *
 * @param path Path.
 * @param picked Picked now, kept.
 * @param kind New kind.
 * @returns Outcome, or null when no stretch changes.
 */
export function pathEditKind(
  path: PathAsset,
  picked: PathEditPicked,
  kind: PathAssetSegmentKind,
): PathEditOutcome | null {
  const changed = pathEditStretchesOf(path, picked).reduce(
    (next, index) => pathAssetSegmentKindSet(next, index, kind),
    path,
  );
  return changed === path ? null : { path: changed, ...pathEditKept(changed, picked) };
}

/**
 * Returns the kind every touched stretch shares, the stretches Kind would
 * change.
 *
 * @param path Path.
 * @param picked Picked now.
 * @returns Shared kind, or null when they differ or there are none.
 */
export function pathEditKindShared(path: PathAsset, picked: PathEditPicked): PathAssetSegmentKind | null {
  const kinds = new Set(pathEditStretchesOf(path, picked).map((index) => path.segments[index]!.kind));
  return kinds.size === 1 ? [...kinds][0]! : null;
}

/**
 * Closes an open path or opens a closed one.
 *
 * @param path Path.
 * @param picked Picked now, kept where it still exists.
 * @returns Outcome, or null when a path of two points would close.
 */
export function pathEditClosedToggle(path: PathAsset, picked: PathEditPicked): PathEditOutcome | null {
  if (!path.closed && path.points.length < 3) return null;
  const changed = pathAssetClosedSet(path, !path.closed);
  return { path: changed, ...pathEditKept(changed, picked) };
}

/**
 * Runs the path the other way, keeping the same points and stretches picked.
 *
 * @param path Path.
 * @param picked Picked now.
 * @returns Outcome.
 */
export function pathEditReverse(path: PathAsset, picked: PathEditPicked): PathEditOutcome {
  const { pointOf, stretchOf } = pathAssetReverseIndices(path);
  const sorted = (indices: readonly number[]): number[] => [...indices].sort((a, b) => a - b);
  return {
    path: pathAssetReverse(path),
    points: sorted(picked.points.map(pointOf)),
    segments: sorted(picked.segments.map(stretchOf)),
  };
}

/**
 * Twists the picked points, and the ends of the picked stretches, further by an
 * angle; with nothing picked the whole path twists.
 *
 * @param path Path.
 * @param picked Picked now, kept.
 * @param degrees Angle to add, in degrees.
 * @returns Outcome, or null when no twist changes.
 */
export function pathEditTwist(path: PathAsset, picked: PathEditPicked, degrees: number): PathEditOutcome | null {
  return pathEditTwisted(path, picked, pathAssetTiltsTurn(path, pathEditPointsOf(path, picked), degrees));
}

/**
 * Takes the twist off the picked points, and the ends of the picked stretches;
 * with nothing picked off the whole path.
 *
 * @param path Path.
 * @param picked Picked now, kept.
 * @returns Outcome, or null when no twist changes.
 */
export function pathEditTwistReset(path: PathAsset, picked: PathEditPicked): PathEditOutcome | null {
  return pathEditTwisted(path, picked, pathAssetTiltsSet(path, pathEditPointsOf(path, picked), 0));
}

/**
 * Returns the points a twist changes: the picked points and the ends of the
 * picked stretches, or every point with nothing picked.
 *
 * @param path Path.
 * @param picked Picked now.
 * @returns Point indices, in order.
 */
export function pathEditPointsOf(path: PathAsset, picked: PathEditPicked): number[] {
  const count = path.points.length;
  const ends = picked.segments
    .filter((index) => index < path.segments.length)
    .flatMap((index) => [index, (index + 1) % count]);
  const points = [...new Set([...picked.points.filter((index) => index < count), ...ends])].sort((a, b) => a - b);
  return points.length > 0 ? points : path.points.map((_, index) => index);
}

/**
 * Returns the outcome of a twist change, or null when nothing changed.
 *
 * @param before Path before.
 * @param picked Picked now, kept.
 * @param after Path after.
 * @returns Outcome, or null.
 */
function pathEditTwisted(before: PathAsset, picked: PathEditPicked, after: PathAsset): PathEditOutcome | null {
  const same = JSON.stringify(before.tilts ?? []) === JSON.stringify(after.tilts ?? []);
  return same ? null : { path: after, ...pathEditKept(after, picked) };
}

/**
 * Returns the stretches a kind change touches: the picked stretches and those
 * on either side of each picked point, or every stretch with nothing picked.
 *
 * @param path Path.
 * @param picked Picked now.
 * @returns Stretch indices, in order.
 */
function pathEditStretchesOf(path: PathAsset, picked: PathEditPicked): number[] {
  const around = pathAssetStretchesAround(path, picked.points);
  const chosen = [...new Set([...picked.segments, ...around])].filter((index) => index < path.segments.length);
  return chosen.length > 0 ? chosen.sort((a, b) => a - b) : path.segments.map((_, index) => index);
}

/**
 * Returns the stretches Subdivide cuts: the picked stretches and those whose
 * both ends are picked points, else the stretches on either side of a lone
 * picked point, or none, which cuts all, with nothing picked.
 *
 * @param path Path.
 * @param picked Picked now.
 * @returns Stretch indices.
 */
function pathEditStretchesBetween(path: PathAsset, picked: PathEditPicked): number[] {
  const count = path.points.length;
  const points = new Set(picked.points);
  const between = path.segments
    .map((_, index) => index)
    .filter((index) => points.has(index) && points.has((index + 1) % count));
  const chosen = [...new Set([...picked.segments, ...between])];
  return chosen.length > 0 ? chosen : pathAssetStretchesAround(path, picked.points);
}

/**
 * Returns what stays picked on a changed path: the indices it still has.
 *
 * @param path Changed path.
 * @param picked Picked before.
 * @returns Picked after.
 */
function pathEditKept(path: PathAsset, picked: PathEditPicked): PathEditPicked {
  return {
    points: picked.points.filter((index) => index < path.points.length),
    segments: picked.segments.filter((index) => index < path.segments.length),
  };
}
