import { pathAssetEncode, type PathAsset, type PathAssetSegment } from '@/path/model/path_asset.js';

/** Parameters of the Path Array modifier, and the matching inputs of its port. */
export interface PathArrayCase {
  /** What the case checks. */
  name: string;
  /** Parameters of the built-in modifier. */
  parameters: Record<string, unknown>;
  /** Inputs of the Solid Script port. */
  inputs: Record<string, string>;
}

/**
 * Builds a path through points with one kind of stretch.
 *
 * @param points Points.
 * @param segment Stretch between each two points.
 * @param closed True to join the end back to the start.
 * @param tilts Twist of each point, or none.
 * @returns Path.
 */
export function pathArrayPath(
  points: PathAsset['points'],
  segment: PathAssetSegment,
  closed = false,
  tilts?: number[],
): PathAsset {
  const stretches = closed ? points.length : points.length - 1;
  return {
    points,
    segments: Array.from({ length: Math.max(0, stretches) }, () => segment),
    closed,
    ...(tilts ? { tilts } : {}),
  };
}

/**
 * Builds one case: the same path text, count and Align for both.
 *
 * @param name What the case checks.
 * @param path Path, or stored path text.
 * @param count Copies including the original.
 * @param align Whether copies turn with the path.
 * @returns Case.
 */
export function pathArrayCase(name: string, path: PathAsset | string, count: number, align: boolean): PathArrayCase {
  const text = typeof path === 'string' ? path : pathAssetEncode(path);
  return {
    name,
    parameters: { count, align, inputs: { Path: text } },
    inputs: { path: text, count: String(count), align: align ? 'Yes' : 'No' },
  };
}

/** An L of three points on the floor. */
const PATH_ARRAY_L: PathAsset['points'] = [
  [0, 0, 0],
  [4, 0, 0],
  [4, 1, -3],
];

/** A square on the floor. */
const PATH_ARRAY_SQUARE: PathAsset['points'] = [
  [-2, 0, -2],
  [2, 0, -2],
  [2, 0, 2],
  [-2, 0, 2],
];

/** Cases with a path of its own, over every kind of stretch. */
export const PATH_ARRAY_OWN_CASES: readonly PathArrayCase[] = [
  { name: 'defaults', parameters: {}, inputs: {} },
  pathArrayCase('straight, aligned', pathArrayPath(PATH_ARRAY_L, { kind: 'Straight' }), 5, true),
  pathArrayCase('straight, not aligned', pathArrayPath(PATH_ARRAY_L, { kind: 'Straight' }), 5, false),
  pathArrayCase('smooth', pathArrayPath(PATH_ARRAY_L, { kind: 'Smooth' }), 7, true),
  pathArrayCase('bezier', pathArrayPath(PATH_ARRAY_L, { kind: 'Bezier', out: [1, 2, 0], in: [0, 1, 1] }), 6, true),
  pathArrayCase('arc', pathArrayPath(PATH_ARRAY_L, { kind: 'Arc', degrees: 120, axis: [0, 1, 0] }), 9, true),
  pathArrayCase('quadratic', pathArrayPath(PATH_ARRAY_L, { kind: 'Quadratic', control: [0, 1, -1] }), 4, true),
  pathArrayCase('closed', pathArrayPath(PATH_ARRAY_SQUARE, { kind: 'Straight' }, true), 8, true),
  pathArrayCase('closed smooth', pathArrayPath(PATH_ARRAY_SQUARE, { kind: 'Smooth' }, true), 5, false),
  pathArrayCase('tilted', pathArrayPath(PATH_ARRAY_L, { kind: 'Straight' }, false, [0, 90, 450]), 6, true),
  pathArrayCase(
    'tilted, not aligned',
    pathArrayPath(PATH_ARRAY_L, { kind: 'Straight' }, false, [0, 90, 450]),
    6,
    false,
  ),
  pathArrayCase(
    'tilted closed arc',
    pathArrayPath(PATH_ARRAY_SQUARE, { kind: 'Arc', degrees: 60, axis: [0, 1, 0] }, true, [0, 30, -45, 720]),
    7,
    true,
  ),
  pathArrayCase('count 1', pathArrayPath(PATH_ARRAY_L, { kind: 'Straight' }), 1, true),
  pathArrayCase('count 2', pathArrayPath(PATH_ARRAY_L, { kind: 'Straight' }), 2, true),
  pathArrayCase('many', pathArrayPath(PATH_ARRAY_L, { kind: 'Bezier', out: [1, 2, 0], in: [0, 1, 1] }), 64, true),
  pathArrayCase(
    'turning back',
    pathArrayPath(
      [
        [0, 0, 0],
        [3, 0, 0],
        [0, 0, 0.001],
      ],
      { kind: 'Straight' },
    ),
    5,
    true,
  ),
];

/** Cases whose path lays out no copies, or no path at all. */
export const PATH_ARRAY_DEGENERATE_CASES: readonly PathArrayCase[] = [
  pathArrayCase(
    'zero length',
    pathArrayPath(
      [
        [1, 1, 1],
        [1, 1, 1],
      ],
      { kind: 'Straight' },
    ),
    4,
    true,
  ),
  pathArrayCase(
    'zero length stretch inside',
    pathArrayPath(
      [
        [0, 0, 0],
        [0, 0, 0],
        [2, 0, 0],
      ],
      { kind: 'Straight' },
      false,
      [0, 45, 90],
    ),
    4,
    true,
  ),
  pathArrayCase('single point', '{"points": [[1, 2, 3]], "segments": [], "closed": false}', 4, true),
  pathArrayCase('not a path', 'nope', 3, true),
];
