import { describe, expect, it } from 'vitest';
import {
  pathEditAdd,
  pathEditClosedToggle,
  pathEditDelete,
  pathEditKind,
  pathEditKindShared,
  pathEditPointsOf,
  pathEditReverse,
  pathEditSubdivide,
  pathEditTwist,
  pathEditTwistReset,
} from '@/path/edit/path_edit_actions.js';
import { PATH_ASSET_MAX_POINTS, PATH_ASSET_TILT_LIMIT, type PathAsset } from '@/path/model/path_asset.js';

/** Nothing picked. */
const NONE = { points: [], segments: [] };

/**
 * Returns a straight open path through points one metre apart along X.
 *
 * @param count Number of points.
 * @param closed Whether it is closed.
 * @returns Path.
 */
function row(count: number, closed = false): PathAsset {
  const points = Array.from({ length: count }, (_, index) => [index, 0, index % 2] as const);
  const stretches = closed ? count : count - 1;
  return { points, segments: Array.from({ length: stretches }, () => ({ kind: 'Straight' as const })), closed };
}

describe('Add', () => {
  it('carries on past the end of an open path with nothing picked', () => {
    const outcome = pathEditAdd(row(3), NONE);
    expect(outcome?.path.points.at(-1)).toEqual([3, 0, -1]);
    expect(outcome).toMatchObject({ points: [3], segments: [] });
  });

  it('splits the stretch after the last picked point', () => {
    const outcome = pathEditAdd(row(4), { points: [0, 1], segments: [] });
    expect(outcome?.path.points[2]).toEqual([1.5, 0, 0.5]);
    expect(outcome?.points).toEqual([2]);
  });

  it('closes a loop through the new point on a closed path', () => {
    const outcome = pathEditAdd(row(3, true), { points: [2], segments: [] });
    expect(outcome?.path.points).toHaveLength(4);
    expect(outcome?.path.points[3]).toEqual([1, 0, 0]);
  });

  it('adds nothing to a full path', () => {
    expect(pathEditAdd(row(PATH_ASSET_MAX_POINTS), NONE)).toBeNull();
  });
});

describe('Subdivide', () => {
  it('cuts every stretch with nothing picked', () => {
    const outcome = pathEditSubdivide(row(3), NONE);
    expect(outcome?.path.points.map((point) => point[0])).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(outcome?.points).toEqual([1, 3]);
  });

  it('cuts only the stretch between two picked points', () => {
    const outcome = pathEditSubdivide(row(4), { points: [1, 2], segments: [] });
    expect(outcome?.path.points.map((point) => point[0])).toEqual([0, 1, 1.5, 2, 3]);
  });

  it('cuts the stretches on either side of a lone picked point', () => {
    const outcome = pathEditSubdivide(row(4), { points: [1], segments: [] });
    expect(outcome?.path.points.map((point) => point[0])).toEqual([0, 0.5, 1, 1.5, 2, 3]);
  });

  it('cuts a picked stretch, including the one closing a loop', () => {
    const outcome = pathEditSubdivide(row(3, true), { points: [], segments: [2] });
    expect(outcome?.path.points[3]).toEqual([1, 0, 0]);
    expect(outcome?.points).toEqual([3]);
  });

  it('cuts nothing on a full path', () => {
    expect(pathEditSubdivide(row(PATH_ASSET_MAX_POINTS), NONE)).toBeNull();
  });
});

describe('Delete', () => {
  it('removes the picked points and picks the next', () => {
    const outcome = pathEditDelete(row(5), { points: [1, 3], segments: [] });
    expect(outcome?.path.points.map((point) => point[0])).toEqual([0, 2, 4]);
    expect(outcome?.points).toEqual([1]);
  });

  it('picks the new last point after removing the end', () => {
    expect(pathEditDelete(row(3), { points: [2], segments: [] })?.points).toEqual([1]);
  });

  it('does nothing with no point picked or under two left', () => {
    expect(pathEditDelete(row(3), { points: [], segments: [0] })).toBeNull();
    expect(pathEditDelete(row(2), { points: [0], segments: [] })).toBeNull();
  });
});

describe('Kind', () => {
  it('changes every stretch with nothing picked', () => {
    const outcome = pathEditKind(row(3), NONE, 'Smooth');
    expect(outcome?.path.segments.map((segment) => segment.kind)).toEqual(['Smooth', 'Smooth']);
  });

  it('changes the stretches on either side of a picked point, making it smooth or a corner', () => {
    const outcome = pathEditKind(row(5), { points: [2], segments: [] }, 'Smooth');
    expect(outcome?.path.segments.map((segment) => segment.kind)).toEqual(['Straight', 'Smooth', 'Smooth', 'Straight']);
    const corner = pathEditKind(outcome!.path, { points: [2], segments: [] }, 'Straight');
    expect(corner?.path.segments.every((segment) => segment.kind === 'Straight')).toBe(true);
  });

  it('wraps round the first point of a closed path', () => {
    const outcome = pathEditKind(row(4, true), { points: [0], segments: [] }, 'Bezier');
    expect(outcome?.path.segments.map((segment) => segment.kind)).toEqual(['Bezier', 'Straight', 'Straight', 'Bezier']);
  });

  it('does nothing when the kind is already set, and tells the shared kind', () => {
    expect(pathEditKind(row(3), NONE, 'Straight')).toBeNull();
    expect(pathEditKindShared(row(3), NONE)).toBe('Straight');
    const mixed = pathEditKind(row(3), { points: [], segments: [0] }, 'Arc')!.path;
    expect(pathEditKindShared(mixed, NONE)).toBeNull();
    expect(pathEditKindShared(mixed, { points: [], segments: [0] })).toBe('Arc');
  });

  it('keeps the picked points and stretches', () => {
    expect(pathEditKind(row(3), { points: [1], segments: [0] }, 'Smooth')).toMatchObject({
      points: [1],
      segments: [0],
    });
  });
});

describe('Closed', () => {
  it('closes and opens a path, dropping a picked closing stretch', () => {
    const closed = pathEditClosedToggle(row(3), NONE);
    expect(closed?.path.closed).toBe(true);
    expect(closed?.path.segments).toHaveLength(3);
    const open = pathEditClosedToggle(closed!.path, { points: [2], segments: [2] });
    expect(open).toMatchObject({ points: [2], segments: [] });
    expect(open?.path.segments).toHaveLength(2);
  });

  it('never closes two points', () => {
    expect(pathEditClosedToggle(row(2), NONE)).toBeNull();
  });
});

describe('Reverse', () => {
  it('keeps the same points picked on an open path', () => {
    const path = row(4);
    const outcome = pathEditReverse(path, { points: [0, 1], segments: [2] });
    expect(outcome.points.map((index) => outcome.path.points[index])).toEqual([path.points[1], path.points[0]]);
    expect(outcome.segments).toEqual([0]);
  });

  it('keeps the same points and stretches picked on a closed path', () => {
    const path = {
      ...row(4, true),
      segments: row(4, true).segments.map((_, index) => ({
        kind: index === 3 ? ('Smooth' as const) : ('Straight' as const),
      })),
    };
    const outcome = pathEditReverse(path, { points: [1], segments: [3] });
    expect(outcome.path.points[outcome.points[0]!]).toEqual(path.points[1]);
    expect(outcome.path.segments[outcome.segments[0]!]?.kind).toBe('Smooth');
  });

  it('gives back the same path when reversed twice', () => {
    const path = { ...row(5), tilts: [0, 10, 20, 30, 40] };
    const twice = pathEditReverse(pathEditReverse(path, NONE).path, NONE);
    expect(twice.path).toEqual(path);
  });
});

describe('Twist', () => {
  it('twists the whole path with nothing picked', () => {
    expect(pathEditTwist(row(3), NONE, 90)?.path.tilts).toEqual([90, 90, 90]);
  });

  it('twists the picked points and the ends of picked stretches', () => {
    expect(pathEditTwist(row(4), { points: [0], segments: [2] }, -45)?.path.tilts).toEqual([-45, 0, -45, -45]);
    expect(pathEditPointsOf(row(3, true), { points: [], segments: [2] })).toEqual([0, 2]);
  });

  it('adds up to several turns and stops at the limit', () => {
    let path = row(2);
    for (let turn = 0; turn < 12; turn++) path = pathEditTwist(path, { points: [1], segments: [] }, 360)?.path ?? path;
    expect(path.tilts).toEqual([0, PATH_ASSET_TILT_LIMIT]);
    expect(pathEditTwist(path, { points: [1], segments: [] }, 360)).toBeNull();
  });

  it('ignores a twist that is not a number', () => {
    expect(pathEditTwist(row(2), NONE, Number.NaN)).toBeNull();
    expect(pathEditTwist(row(2), NONE, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('resets the twist, leaving the path as if it never had one', () => {
    const twisted = pathEditTwist(row(3), NONE, 30)!.path;
    const reset = pathEditTwistReset(twisted, NONE);
    expect(reset?.path).toEqual(row(3));
    expect(pathEditTwistReset(row(3), NONE)).toBeNull();
  });

  it('ignores picked indices the path no longer has', () => {
    expect(pathEditTwist(row(2), { points: [7], segments: [9] }, 10)?.path.tilts).toEqual([10, 10]);
  });
});
