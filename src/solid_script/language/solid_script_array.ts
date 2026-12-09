import * as THREE from 'three';
import {
  solidScriptPathDirections,
  solidScriptPathLength,
  solidScriptPathSides,
  solidScriptPathStops,
  solidScriptPathValuesAt,
  type SolidScriptPathStop,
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
  /** Centre of the object copied; Along Path puts it on the Path. */
  origin: THREE.Vector3;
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

/** Shortest stretch of a Path that counts, in metres. */
const SOLID_SCRIPT_ARRAY_EPSILON = 1e-9;

/** The Path Along Path walks: its distinct points, the first again when closed. */
interface SolidScriptArrayWalk {
  /** Points, as numbers. */
  points: number[][];
  /** Tilt of each point in degrees; none when the Path has none. */
  tilts: number[];
}

/**
 * Drops the points of the Path that repeat the one before, with their tilts,
 * and walks a closed Path back to its first point.
 *
 * @param layout Layout.
 * @returns Walk.
 */
function solidScriptArrayWalk(layout: SolidScriptArrayLayout): SolidScriptArrayWalk {
  const all = layout.path.map(([x = 0, y = 0, z = 0]) => new THREE.Vector3(x, y, z));
  const kept = all.flatMap((point, index) =>
    index === 0 || point.distanceTo(all[index - 1] ?? point) > SOLID_SCRIPT_ARRAY_EPSILON ? [index] : [],
  );
  const last = all[kept[kept.length - 1] ?? 0];
  if (layout.closed && kept.length > 1 && last && all[0] && last.distanceTo(all[0]) <= SOLID_SCRIPT_ARRAY_EPSILON)
    kept.pop();
  if (kept.length < 2) throw new Error('Array Along Path needs a Path with some length');
  const walked = layout.closed ? [...kept, kept[0] ?? 0] : kept;
  const tilted = layout.align && layout.tilts.length === layout.path.length;
  return {
    points: walked.map((index) => layout.path[index] ?? [0, 0, 0]),
    tilts: tilted ? walked.map((index) => layout.tilts[index] ?? 0) : [],
  };
}

/**
 * Turns an object so its front (Z) runs the way the Path runs at its spot and
 * its top (Y) faces the Path's up side there, as Sweep Along Path turns its
 * profile, then rolls it about that way by the Path's tilt there,
 * counter-clockwise looking back along the Path.
 *
 * @param direction Unit direction of the stretch holding the spot.
 * @param side Unit side of that stretch, as a sweep carries it.
 * @param tilt Degrees of tilt at the spot.
 * @returns Turn.
 */
function solidScriptArrayTurn(direction: THREE.Vector3, side: THREE.Vector3, tilt: number): THREE.Matrix4 {
  const up = new THREE.Vector3().crossVectors(direction, side);
  const turn = new THREE.Matrix4().makeBasis(side, up, direction);
  if (tilt === 0) return turn;
  return new THREE.Matrix4().makeRotationAxis(direction, THREE.MathUtils.degToRad(tilt)).multiply(turn);
}

/** A walked Path with the way each stretch runs and, for Align, faces. */
interface SolidScriptArrayFrames {
  /** Walked points. */
  points: THREE.Vector3[];
  /** Unit direction of each stretch. */
  directions: THREE.Vector3[];
  /** Unit side of each stretch, as a sweep carries it; none without Align. */
  sides: THREE.Vector3[];
}

/**
 * Works out the way each stretch of a walked Path runs and faces.
 *
 * @param walk Walk.
 * @param align True when objects turn with the Path.
 * @returns Frames.
 */
function solidScriptArrayFrames(walk: SolidScriptArrayWalk, align: boolean): SolidScriptArrayFrames {
  const points = walk.points.map(([x = 0, y = 0, z = 0]) => new THREE.Vector3(x, y, z));
  const directions = solidScriptPathDirections(points, false);
  return { points, directions, sides: align ? solidScriptPathSides(directions, []) : [] };
}

/**
 * Places a spot on a walked Path, turned with it when Align is on.
 *
 * @param frames Frames.
 * @param stop Stretch and fraction of the spot.
 * @param tilt Degrees of tilt at the spot.
 * @returns Matrix from the Path's space to the spot.
 */
function solidScriptArraySpot(frames: SolidScriptArrayFrames, stop: SolidScriptPathStop, tilt: number): THREE.Matrix4 {
  const from = frames.points[stop.stretch - 1];
  const to = frames.points[stop.stretch];
  const spot = from && to ? from.clone().lerp(to, stop.t) : new THREE.Vector3();
  const direction = frames.directions[stop.stretch - 1];
  const side = frames.sides[stop.stretch - 1];
  const turn = direction && side ? solidScriptArrayTurn(direction, side, tilt) : new THREE.Matrix4();
  return new THREE.Matrix4().makeTranslation(spot).multiply(turn);
}

/**
 * Moves each object from its centre to its spot on a Path, evenly by length
 * from the start, and turns it with the Path, rolled by its tilt, when Align is
 * on. A closed Path leaves no spot on top of the first.
 *
 * @param layout Layout.
 * @returns Matrix of every object, the original first.
 */
function solidScriptArrayPath(layout: SolidScriptArrayLayout): THREE.Matrix4[] {
  const walk = solidScriptArrayWalk(layout);
  const total = solidScriptPathLength(walk.points);
  const spots = layout.closed ? layout.count + 1 : Math.max(2, layout.count);
  const targets = Array.from({ length: layout.count }, (_, index) => (total * index) / (spots - 1));
  const tilts = walk.tilts.length > 0 ? solidScriptPathValuesAt(walk.points, walk.tilts, targets) : [];
  const frames = solidScriptArrayFrames(walk, layout.align);
  const fromCenter = new THREE.Matrix4().makeTranslation(layout.origin.clone().negate());
  return solidScriptPathStops(walk.points, targets).map((stop, index) =>
    solidScriptArraySpot(frames, stop, tilts[index] ?? 0).multiply(fromCenter),
  );
}

/**
 * Where each object of an Array goes, in the line's own space: the original
 * stays for a Line or Circle, and goes on the Path too for Along Path.
 *
 * @param layout Layout.
 * @returns Matrix of every object, the original first.
 */
export function solidScriptArrayMatrices(layout: SolidScriptArrayLayout): THREE.Matrix4[] {
  if (layout.shape === 'Along Path') return solidScriptArrayPath(layout);
  if (layout.count <= 1) return [new THREE.Matrix4()];
  const copies = layout.shape === 'Circle' ? solidScriptArrayCircle(layout) : solidScriptArrayLine(layout);
  return [new THREE.Matrix4(), ...copies];
}
