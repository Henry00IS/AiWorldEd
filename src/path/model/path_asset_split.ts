import { solidScriptPathCatmullHandles } from '@/solid_script/language/solid_script_path_splines.js';
import {
  PATH_ASSET_MAX_POINTS,
  pathAssetFromData,
  pathAssetTilt,
  type PathAsset,
  type PathAssetPoint,
  type PathAssetSegment,
} from './path_asset.js';
import { pathAssetArcPointAt } from './path_asset_arc.js';
import { pathAssetStretchEnds } from './path_asset_edit.js';

/** Decimals a point or handle worked out by a split keeps. */
const PATH_ASSET_SPLIT_DECIMALS = 6;

/** Smallest sweep an Arc keeps, in degrees; a smaller piece becomes Straight. */
const PATH_ASSET_SPLIT_ARC_LEAST = 1;

/** A stretch cut in two: the new point and the stretches on either side. */
interface PathAssetSplitPieces {
  /** New point. */
  point: PathAssetPoint;
  /** Stretch from the start to the new point. */
  first: PathAssetSegment;
  /** Stretch from the new point to the end. */
  second: PathAssetSegment;
}

/**
 * Cuts a stretch in two at a part of the way along it, keeping its shape: the
 * new point lies on the stretch, a Bezier or Quadratic is split into two of its
 * kind that trace the same curve, an Arc into two arcs of the same circle, and
 * the new point's twist is the blend of its ends'.
 *
 * @param path Path.
 * @param index Stretch index.
 * @param part Part of the way along, strictly between 0 and 1.
 * @returns Changed path; the same path for a stretch it cannot cut or a path
 *   with the most points.
 */
export function pathAssetStretchSplit(path: PathAsset, index: number, part: number): PathAsset {
  const segment = path.segments[index];
  if (!segment || !(part > 0 && part < 1) || path.points.length >= PATH_ASSET_MAX_POINTS) return path;
  const pieces = pathAssetSplitPieces(path, index, segment, part);
  const points = [...path.points];
  points.splice(index + 1, 0, pieces.point);
  const segments = [...path.segments];
  segments.splice(index, 1, pieces.first, pieces.second);
  const tilts = path.points.map((_, at) => pathAssetTilt(path, at));
  const next = pathAssetTilt(path, (index + 1) % path.points.length);
  tilts.splice(index + 1, 0, pathAssetSplitMix(tilts[index] ?? 0, next, part));
  return pathAssetFromData({ points, segments, closed: path.closed, tilts }) ?? path;
}

/**
 * Cuts each of several stretches in half, keeping the shape of the path.
 *
 * @param path Path.
 * @param stretches Stretch indices; none cuts every stretch.
 * @returns Changed path and the indices of the new points, in order.
 */
export function pathAssetSubdivide(
  path: PathAsset,
  stretches: readonly number[],
): { path: PathAsset; added: number[] } {
  const chosen = stretches.length > 0 ? stretches : path.segments.map((_, index) => index);
  const valid = [...new Set(chosen)]
    .filter((index) => index >= 0 && index < path.segments.length)
    .sort((a, b) => a - b);
  const room = Math.max(0, PATH_ASSET_MAX_POINTS - path.points.length);
  const cut = valid.slice(0, room);
  const changed = [...cut].reverse().reduce((next, index) => pathAssetStretchSplit(next, index, 0.5), path);
  return { path: changed, added: cut.map((index, order) => index + 1 + order) };
}

/**
 * Works out the new point and the two stretches of a cut, by kind.
 *
 * @param path Path.
 * @param index Stretch index.
 * @param segment Stretch.
 * @param part Part of the way along.
 * @returns Pieces.
 */
function pathAssetSplitPieces(
  path: PathAsset,
  index: number,
  segment: PathAssetSegment,
  part: number,
): PathAssetSplitPieces {
  const [start, end] = pathAssetStretchEnds(path, index);
  if (segment.kind === 'Bezier') return pathAssetSplitBezier(start, end, segment, part);
  if (segment.kind === 'Quadratic') return pathAssetSplitQuadratic(start, end, segment, part);
  if (segment.kind === 'Arc') return pathAssetSplitArc(start, end, segment, part);
  if (segment.kind === 'Smooth') return pathAssetSplitSmooth(path, index, part);
  return { point: pathAssetSplitTidy(pathAssetSplitLerp(start, end, part)), first: segment, second: segment };
}

/**
 * Cuts a Bezier stretch into two Bezier stretches on the same curve.
 *
 * @param start Start point.
 * @param end End point.
 * @param segment Bezier stretch.
 * @param part Part of the way along.
 * @returns Pieces.
 */
function pathAssetSplitBezier(
  start: PathAssetPoint,
  end: PathAssetPoint,
  segment: PathAssetSegment,
  part: number,
): PathAssetSplitPieces {
  const out = pathAssetSplitAdd(start, segment.out ?? [0, 0, 0]);
  const into = pathAssetSplitAdd(end, segment.in ?? [0, 0, 0]);
  const [a, b, c] = [
    pathAssetSplitLerp(start, out, part),
    pathAssetSplitLerp(out, into, part),
    pathAssetSplitLerp(into, end, part),
  ];
  const [d, e] = [pathAssetSplitLerp(a, b, part), pathAssetSplitLerp(b, c, part)];
  const point = pathAssetSplitLerp(d, e, part);
  return {
    point: pathAssetSplitTidy(point),
    first: { kind: 'Bezier', out: pathAssetSplitOffset(start, a), in: pathAssetSplitOffset(point, d) },
    second: { kind: 'Bezier', out: pathAssetSplitOffset(point, e), in: pathAssetSplitOffset(end, c) },
  };
}

/**
 * Cuts a Quadratic stretch into two Quadratic stretches on the same curve, each
 * control stored from the middle of its own stretch.
 *
 * @param start Start point.
 * @param end End point.
 * @param segment Quadratic stretch.
 * @param part Part of the way along.
 * @returns Pieces.
 */
function pathAssetSplitQuadratic(
  start: PathAssetPoint,
  end: PathAssetPoint,
  segment: PathAssetSegment,
  part: number,
): PathAssetSplitPieces {
  const control = pathAssetSplitAdd(pathAssetSplitLerp(start, end, 0.5), segment.control ?? [0, 0, 0]);
  const [a, b] = [pathAssetSplitLerp(start, control, part), pathAssetSplitLerp(control, end, part)];
  const point = pathAssetSplitLerp(a, b, part);
  return {
    point: pathAssetSplitTidy(point),
    first: { kind: 'Quadratic', control: pathAssetSplitOffset(pathAssetSplitLerp(start, point, 0.5), a) },
    second: { kind: 'Quadratic', control: pathAssetSplitOffset(pathAssetSplitLerp(point, end, 0.5), b) },
  };
}

/**
 * Cuts an Arc into two arcs of the same circle about the same axis; a piece
 * that would sweep less than a degree becomes Straight.
 *
 * @param start Start point.
 * @param end End point.
 * @param segment Arc stretch.
 * @param part Part of the sweep.
 * @returns Pieces.
 */
function pathAssetSplitArc(
  start: PathAssetPoint,
  end: PathAssetPoint,
  segment: PathAssetSegment,
  part: number,
): PathAssetSplitPieces {
  const degrees = segment.degrees ?? 90;
  const axis = segment.axis ?? [0, 1, 0];
  const piece = (sweep: number): PathAssetSegment =>
    Math.abs(sweep) >= PATH_ASSET_SPLIT_ARC_LEAST ? { kind: 'Arc', degrees: sweep, axis } : { kind: 'Straight' };
  const point = pathAssetArcPointAt(start, end, degrees, axis, part) as unknown as PathAssetPoint;
  return { point: pathAssetSplitTidy(point), first: piece(degrees * part), second: piece(degrees * (1 - part)) };
}

/**
 * Cuts a Smooth stretch at the point its rope passes a part of the way along.
 *
 * @param path Path.
 * @param index Stretch index.
 * @param part Part of the way along.
 * @returns Pieces.
 */
function pathAssetSplitSmooth(path: PathAsset, index: number, part: number): PathAssetSplitPieces {
  const [start, end] = pathAssetStretchEnds(path, index);
  const handles = solidScriptPathCatmullHandles(path.points, path.closed);
  const out = handles.right[index] ?? [...start];
  const into = handles.left[(index + 1) % path.points.length] ?? [...end];
  const [a, b, c] = [
    pathAssetSplitLerp(start, out, part),
    pathAssetSplitLerp(out, into, part),
    pathAssetSplitLerp(into, end, part),
  ];
  const point = pathAssetSplitLerp(pathAssetSplitLerp(a, b, part), pathAssetSplitLerp(b, c, part), part);
  return { point: pathAssetSplitTidy(point), first: { kind: 'Smooth' }, second: { kind: 'Smooth' } };
}

/**
 * Blends two numbers.
 *
 * @param from Start.
 * @param to End.
 * @param part Part of the way.
 * @returns Blend.
 */
function pathAssetSplitMix(from: number, to: number, part: number): number {
  return from + (to - from) * part;
}

/**
 * Blends two points.
 *
 * @param from Start.
 * @param to End.
 * @param part Part of the way.
 * @returns Blend.
 */
function pathAssetSplitLerp(from: readonly number[], to: readonly number[], part: number): PathAssetPoint {
  return [0, 1, 2].map((axis) => pathAssetSplitMix(from[axis] ?? 0, to[axis] ?? 0, part)) as unknown as PathAssetPoint;
}

/**
 * Adds an offset to a point.
 *
 * @param point Point.
 * @param offset Offset.
 * @returns Sum.
 */
function pathAssetSplitAdd(point: readonly number[], offset: readonly number[]): PathAssetPoint {
  return [0, 1, 2].map((axis) => (point[axis] ?? 0) + (offset[axis] ?? 0)) as unknown as PathAssetPoint;
}

/**
 * Returns a point as a tidy offset from another.
 *
 * @param from Base point.
 * @param to Point.
 * @returns Offset.
 */
function pathAssetSplitOffset(from: readonly number[], to: readonly number[]): PathAssetPoint {
  return pathAssetSplitTidy([0, 1, 2].map((axis) => (to[axis] ?? 0) - (from[axis] ?? 0)));
}

/**
 * Rounds a point past floating-point noise, as points placed in the scene are.
 *
 * @param point Point.
 * @returns Tidy point.
 */
export function pathAssetSplitTidy(point: readonly number[]): PathAssetPoint {
  const tidy = (value: number): number => Number(value.toFixed(PATH_ASSET_SPLIT_DECIMALS)) || 0;
  return [tidy(point[0] ?? 0), tidy(point[1] ?? 0), tidy(point[2] ?? 0)];
}
