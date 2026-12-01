import type { SolidScriptPathSegment } from '@/solid_script/language/solid_script_path_model.js';

/**
 * Most degrees a path turns between two steps it is drawn in, so a sweep along
 * a twisted stretch shows the whole twist rather than only its ends.
 */
export const PATH_ASSET_TWIST_STEP_DEGREES = 15;

/**
 * Gives the segments of a twisted script path drawn finely enough for their
 * twist: a straight stretch that twists more than a step becomes a straight
 * Bezier, still a straight line, drawn in one step per step of twist, and a
 * curved one gets at least as many steps. Points and their count stay the
 * same.
 *
 * @param points Script points.
 * @param segments Script segments, one from each point to the next.
 * @param tilts Twist of each point, in degrees.
 * @returns Segments.
 */
export function pathAssetScriptTwisted(
  points: readonly number[][],
  segments: readonly SolidScriptPathSegment<number[]>[],
  tilts: readonly number[],
): SolidScriptPathSegment<number[]>[] {
  return segments.map((segment, index) => {
    const next = (index + 1) % points.length;
    const steps = Math.ceil(Math.abs((tilts[next] ?? 0) - (tilts[index] ?? 0)) / PATH_ASSET_TWIST_STEP_DEGREES);
    if (segment.kind === 'bezier') return { ...segment, resolution: Math.max(segment.resolution, steps) };
    if (steps <= 1) return segment;
    const [start, end] = [points[index] ?? [], points[next] ?? []];
    const third = (part: number): number[] => start.map((value, axis) => value + ((end[axis] ?? value) - value) * part);
    return { kind: 'bezier', out: third(1 / 3), in: third(2 / 3), resolution: steps };
  });
}
