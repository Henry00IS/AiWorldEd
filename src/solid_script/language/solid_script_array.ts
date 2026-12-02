import * as THREE from 'three';
import {
  solidScriptPathDirection,
  solidScriptPathResample,
  solidScriptPathResampleValues,
} from './solid_script_path.js';
import { solidScriptPathSample, solidScriptPathSampleTilts, type SolidScriptPath } from './solid_script_path_model.js';

/** How Array lays out its copies. */
export const SOLID_SCRIPT_ARRAY_SHAPES = ['Line', 'Circle', 'Along Path'] as const;

/** One of the Array shapes. */
export type SolidScriptArrayShape = (typeof SOLID_SCRIPT_ARRAY_SHAPES)[number];

/** Most objects one Array line makes. */
export const SOLID_SCRIPT_ARRAY_COUNT_MAX = 1000;

/** What Array reads to lay out its copies, in the line's own space. */
export interface SolidScriptArrayLayout {
  /** How many objects there are in the end, the original first. */
  count: number;
  /** Line, Circle or Along Path. */
  shape: SolidScriptArrayShape;
  /** Step from one copy to the next on a Line. */
  offset: THREE.Vector3;
  /** Axis a Circle turns around. */
  axis: THREE.Vector3;
  /** Point a Circle turns around. */
  center: THREE.Vector3;
  /** Degrees a Circle spreads over; a whole turn leaves no copy on the first. */
  angle: number;
  /** Points of the Path, for Along Path. */
  path: number[][];
  /** Whether the Path joins its end back to its start. */
  closed: boolean;
  /** Whether copies along a Path turn with it. */
  align: boolean;
  /**
   * Tilt in degrees of each point of the Path, as a sweep turns by it; none
   * when the Path has none.
   */
  tilts: number[];
}

/** The points, closing and tilts Along Path lays copies out by. */
export interface SolidScriptArrayAlong {
  /** Points of the Path, sampled along its curves. */
  path: number[][];
  /** Whether the Path joins its end back to its start. */
  closed: boolean;
  /** Tilt of each point in degrees; none when the Path has none. */
  tilts: number[];
}

/**
 * Reads a drawn Path as Along Path lays copies out by it: its points sampled
 * along its curves, and their tilts when any point is tilted.
 *
 * @param drawn Path.
 * @returns Points, closing and tilts.
 */
export function solidScriptArrayAlong(drawn: SolidScriptPath<number[]>): SolidScriptArrayAlong {
  const tilted = drawn.tilts?.some((tilt) => tilt !== 0) === true;
  return {
    path: solidScriptPathSample(drawn),
    closed: drawn.closed,
    tilts: tilted ? solidScriptPathSampleTilts(drawn) : [],
  };
}

/**
 * Moves of each copy on a Line: one Offset more each time.
 *
 * @param layout Layout.
 * @returns Matrix of copies 1 and on.
 */
function solidScriptArrayLine(layout: SolidScriptArrayLayout): THREE.Matrix4[] {
  return Array.from({ length: layout.count - 1 }, (_, index) =>
    new THREE.Matrix4().makeTranslation(layout.offset.clone().multiplyScalar(index + 1)),
  );
}

/**
 * Turns of each copy around a Circle, evenly over Angle.
 *
 * @param layout Layout.
 * @returns Matrix of copies 1 and on.
 */
function solidScriptArrayCircle(layout: SolidScriptArrayLayout): THREE.Matrix4[] {
  if (layout.axis.lengthSq() < 1e-18) throw new Error('Array Axis must not be 0, 0, 0');
  const axis = layout.axis.clone().normalize();
  const whole = Math.abs(layout.angle) >= 360 - 1e-9;
  const steps = whole ? layout.count : Math.max(1, layout.count - 1);
  const step = THREE.MathUtils.degToRad(layout.angle / steps);
  const to = new THREE.Matrix4().makeTranslation(layout.center);
  const from = new THREE.Matrix4().makeTranslation(layout.center.clone().negate());
  return Array.from({ length: layout.count - 1 }, (_, index) =>
    to
      .clone()
      .multiply(new THREE.Matrix4().makeRotationAxis(axis, step * (index + 1)))
      .multiply(from),
  );
}

/**
 * Gives the tilt of the Path at each spot a copy goes, in degrees: the tilt of
 * each point blended evenly by length between the two points a spot lies
 * between, as a sweep blends it along a stretch. Empty when the Path has none,
 * or does not give one per point.
 *
 * @param layout Layout.
 * @param path Points walked, the first again at the end of a closed Path.
 * @param spots How many spots there are.
 * @returns Tilt per spot, or none.
 */
function solidScriptArrayTilts(layout: SolidScriptArrayLayout, path: number[][], spots: number): number[] {
  const first = layout.tilts[0];
  if (!layout.align || first === undefined || layout.tilts.length !== layout.path.length) return [];
  const walked = layout.closed ? [...layout.tilts, first] : layout.tilts;
  return solidScriptPathResampleValues(path, walked, spots);
}

/**
 * Turns a copy from the way the Path runs at its start to the way it runs at
 * its spot, then rolls it about that way by how far the tilt has changed since
 * the start, counter-clockwise looking back along the Path, as a sweep rolls
 * its profile by tilt. The original stays as it is, so its own tilt is the
 * start.
 *
 * @param from Unit direction at the start.
 * @param to Unit direction at the spot.
 * @param roll Degrees of tilt gained since the start, 0 for none.
 * @returns Turn.
 */
function solidScriptArrayTurn(from: THREE.Vector3, to: THREE.Vector3, roll: number): THREE.Matrix4 {
  const turn = new THREE.Quaternion().setFromUnitVectors(from, to);
  if (roll !== 0) turn.premultiply(new THREE.Quaternion().setFromAxisAngle(to, THREE.MathUtils.degToRad(roll)));
  return new THREE.Matrix4().makeRotationFromQuaternion(turn);
}

/**
 * Moves of each copy along a Path, evenly by length from its start, and turned
 * with the Path, and rolled by its tilt, when Align is on.
 *
 * @param layout Layout.
 * @returns Matrix of copies 1 and on.
 */
function solidScriptArrayPath(layout: SolidScriptArrayLayout): THREE.Matrix4[] {
  const path = layout.closed && layout.path[0] ? [...layout.path, layout.path[0]] : layout.path;
  const usage = 'Array Along Path';
  if (path.length < 2) throw new Error(`${usage} needs a Path of at least 2 points`);
  const spots = layout.closed ? layout.count + 1 : layout.count;
  const points = solidScriptPathResample(path, spots).map(([x = 0, y = 0, z = 0]) => new THREE.Vector3(x, y, z));
  const tilts = solidScriptArrayTilts(layout, path, spots);
  const start = points[0] ?? new THREE.Vector3();
  const way = (index: number): THREE.Vector3 =>
    new THREE.Vector3(...solidScriptPathDirection(path, spots > 1 ? index / (spots - 1) : 0, usage));
  return points.slice(1, layout.count).map((point, index) => {
    const turn = layout.align
      ? solidScriptArrayTurn(way(0), way(index + 1), tilts.length > 0 ? (tilts[index + 1] ?? 0) - (tilts[0] ?? 0) : 0)
      : new THREE.Matrix4();
    return new THREE.Matrix4()
      .makeTranslation(point)
      .multiply(turn)
      .multiply(new THREE.Matrix4().makeTranslation(start.clone().negate()));
  });
}

/**
 * Where each copy of an Array goes, relative to the original, in the line's own
 * space.
 *
 * @param layout Layout.
 * @returns Matrix of each copy after the original.
 */
export function solidScriptArrayMatrices(layout: SolidScriptArrayLayout): THREE.Matrix4[] {
  if (layout.count <= 1) return [];
  if (layout.shape === 'Circle') return solidScriptArrayCircle(layout);
  if (layout.shape === 'Along Path') return solidScriptArrayPath(layout);
  return solidScriptArrayLine(layout);
}
