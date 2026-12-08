import * as THREE from 'three';
import { solidScriptPathUps } from '@/solid_script/language/solid_script_path.js';
import {
  solidScriptPathSample,
  solidScriptPathSampleTilts,
  type SolidScriptPath,
} from '@/solid_script/language/solid_script_path_model.js';
import { pathAssetTilt, type PathAsset } from './path_asset.js';
import { pathAssetScriptPath, pathAssetScriptStarts } from './path_asset_script.js';

/** Smallest change of twist along a stretch, in degrees, that draws a coil. */
const PATH_ASSET_TWIST_COIL_MIN = 0.5;

/**
 * Radius of a coil, as a part of the length of an up line, so the line reaches
 * well past the coil and ten turns along a stretch still read as loops.
 */
export const PATH_ASSET_TWIST_COIL_RADIUS = 0.4;

/**
 * Coil points per twist step of the path, so a coil reads as round even where
 * the path is seen end on.
 */
export const PATH_ASSET_TWIST_COIL_REFINE = 3;

/** The up line of one point: which way its twisted up side faces. */
export interface PathAssetTwistUp {
  /** Point index. */
  point: number;
  /** The point. */
  from: THREE.Vector3;
  /** Tip of the line, on its twisted up side. */
  to: THREE.Vector3;
  /** Way the path runs at the point, which the twist turns about. */
  axis: THREE.Vector3;
  /** Up side the point has without its twist. */
  plain: THREE.Vector3;
}

/**
 * How a path's twist is drawn: up lines on its points and coils round its
 * stretches.
 */
export interface PathAssetTwistView {
  /** Up line of each point. */
  ups: PathAssetTwistUp[];
  /** Coil round each stretch whose twist changes. */
  coils: PathAssetTwistCoil[];
}

/** The coil round one stretch whose twist changes. */
export interface PathAssetTwistCoil {
  /** Stretch index. */
  stretch: number;
  /** Points of the coil, in order along the stretch. */
  points: THREE.Vector3[];
  /** Point of the path each coil point winds round. */
  centres: THREE.Vector3[];
  /** Turns the stretch twists by: positive counterclockwise, 1 a whole turn. */
  turns: number;
}

/** Sampled path with the twisted up side of every sample. */
interface PathAssetTwistSamples {
  /** Sampled points. */
  points: THREE.Vector3[];
  /** Way the path runs at each. */
  axes: THREE.Vector3[];
  /** Up side without twist. */
  plain: THREE.Vector3[];
  /** Up side with twist. */
  twisted: THREE.Vector3[];
}

/** Views worked out already, by path. */
const PATH_ASSET_TWIST_VIEWS = new WeakMap<PathAsset, Map<number, PathAssetTwistView>>();

/**
 * Returns how a path's twist is drawn, in the path's own coordinates: from each
 * point a line of a length toward its twisted up side, the way a sweep turns
 * its profile there, and round each stretch whose twist changes a coil that
 * makes one loop per full turn.
 *
 * @param asset Path asset.
 * @param size Length of an up line.
 * @returns View; empty for a path whose points meet.
 */
export function pathAssetTwistView(asset: PathAsset, size: number): PathAssetTwistView {
  const views = PATH_ASSET_TWIST_VIEWS.get(asset) ?? new Map<number, PathAssetTwistView>();
  PATH_ASSET_TWIST_VIEWS.set(asset, views);
  const known = views.get(size);
  if (known) return known;
  const view = pathAssetTwistViewBuild(asset, size);
  views.set(size, view);
  return view;
}

/**
 * Returns a length for up lines that suits a path: a quarter of its typical
 * stretch, kept between 5 cm and 1 m.
 *
 * @param asset Path asset.
 * @returns Length.
 */
export function pathAssetTwistSize(asset: PathAsset): number {
  const lengths = asset.segments
    .map((_, index) => {
      const [from, to] = [asset.points[index]!, asset.points[(index + 1) % asset.points.length]!];
      return Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    })
    .sort((a, b) => a - b);
  const typical = lengths[Math.floor(lengths.length / 2)] ?? 1;
  return Math.min(1, Math.max(0.05, typical / 4));
}

/**
 * Works out the view of a path's twist.
 *
 * @param asset Path asset.
 * @param size Length of an up line.
 * @returns View.
 */
function pathAssetTwistViewBuild(asset: PathAsset, size: number): PathAssetTwistView {
  const script = pathAssetScriptPath(asset);
  const samples = pathAssetTwistSamples(script);
  if (!samples) return { ups: [], coils: [] };
  const at = pathAssetTwistSampleIndices(asset, script);
  const tip = (index: number): THREE.Vector3 =>
    samples.twisted[index]!.clone().multiplyScalar(size).add(samples.points[index]!);
  const ups = at.map((index, point) => ({
    point,
    from: samples.points[index]!.clone(),
    to: tip(index),
    axis: samples.axes[index]!.clone(),
    plain: samples.plain[index]!.clone(),
  }));
  return { ups, coils: pathAssetTwistCoils(asset, samples, at, size) };
}

/**
 * Returns the coils round the stretches whose twist changes. A coil is as wide
 * as the path's up lines allow, but narrower round a stretch shorter than the
 * typical one, so its loops stay apart.
 *
 * @param asset Path asset.
 * @param samples Sampled path.
 * @param at Sample index of each point.
 * @param size Length of an up line.
 * @returns Coils.
 */
function pathAssetTwistCoils(
  asset: PathAsset,
  samples: PathAssetTwistSamples,
  at: readonly number[],
  size: number,
): PathAssetTwistView['coils'] {
  const count = samples.points.length;
  const radius = size * PATH_ASSET_TWIST_COIL_RADIUS;
  return asset.segments.flatMap((_, stretch) => {
    const next = (stretch + 1) % asset.points.length;
    const change = pathAssetTilt(asset, next) - pathAssetTilt(asset, stretch);
    if (Math.abs(change) < PATH_ASSET_TWIST_COIL_MIN) return [];
    const end = next === 0 ? count : at[next]!;
    const indices = Array.from({ length: end - at[stretch]! + 1 }, (_, step) => (at[stretch]! + step) % count);
    const centres = indices.map((index) => samples.points[index]!.clone());
    const wide = size > 0 ? radius * Math.min(1, pathAssetTwistLength(centres) / 4 / size) : 0;
    const offsets = indices.map((index) => samples.twisted[index]!.clone().multiplyScalar(wide));
    return [{ stretch, ...pathAssetTwistCoilRefine(offsets, centres), turns: change / 360 }];
  });
}

/**
 * Returns a coil with points drawn between its samples, turning evenly from one
 * to the next, so its loops read as round.
 *
 * @param offsets Way and distance of each sample from its centre.
 * @param centres Centre of each sample.
 * @returns Coil points and their centres.
 */
function pathAssetTwistCoilRefine(
  offsets: readonly THREE.Vector3[],
  centres: readonly THREE.Vector3[],
): Pick<PathAssetTwistCoil, 'points' | 'centres'> {
  const points: THREE.Vector3[] = [];
  const middles: THREE.Vector3[] = [];
  offsets.forEach((offset, index) => {
    const next = index + 1 < offsets.length ? index + 1 : index;
    const steps = next === index ? 1 : PATH_ASSET_TWIST_COIL_REFINE;
    for (let step = 0; step < steps; step++) {
      const part = step / PATH_ASSET_TWIST_COIL_REFINE;
      const centre = centres[index]!.clone().lerp(centres[next]!, part);
      points.push(pathAssetTwistCoilBetween(offset, offsets[next]!, part).add(centre));
      middles.push(centre);
    }
  });
  return { points, centres: middles };
}

/**
 * Returns an offset part of the way from one coil offset to the next, turning
 * between them and keeping the distance between theirs.
 *
 * @param from First offset.
 * @param to Next offset.
 * @param part How far along, 0 to 1.
 * @returns Offset.
 */
function pathAssetTwistCoilBetween(from: THREE.Vector3, to: THREE.Vector3, part: number): THREE.Vector3 {
  const length = from.length() + (to.length() - from.length()) * part;
  const mixed = from.clone().lerp(to, part);
  return mixed.lengthSq() > 1e-18 ? mixed.setLength(length) : from.clone();
}

/**
 * Returns the length of a run of points.
 *
 * @param points Points in order.
 * @returns Length.
 */
function pathAssetTwistLength(points: readonly THREE.Vector3[]): number {
  return points.slice(1).reduce((sum, point, index) => sum + point.distanceTo(points[index]!), 0);
}

/**
 * Returns the sample index of each point of a path.
 *
 * @param asset Path asset.
 * @param script Path as a script reads it.
 * @returns Index of each point among the samples.
 */
function pathAssetTwistSampleIndices(asset: PathAsset, script: SolidScriptPath<number[]>): number[] {
  const offsets = script.segments.reduce<number[]>(
    (sums, segment) => [...sums, sums.at(-1)! + (segment.kind === 'bezier' ? segment.resolution : 1)],
    [0],
  );
  const starts = pathAssetScriptStarts(asset).map((start) => offsets[start]!);
  return asset.closed ? starts : [...starts, offsets.at(-1)!];
}

/**
 * Samples a path with the up side of each sample, without and with its twist.
 *
 * @param script Path as a script reads it.
 * @returns Samples, or null when points meet, so samples and up sides differ.
 */
function pathAssetTwistSamples(script: SolidScriptPath<number[]>): PathAssetTwistSamples | null {
  const points = solidScriptPathSample(script).map(([x = 0, y = 0, z = 0]) => new THREE.Vector3(x, y, z));
  const plain = solidScriptPathUps(points, script.closed);
  if (plain.length !== points.length || points.length < 2) return null;
  const tilts = solidScriptPathSampleTilts(script);
  const axes = points.map((_, index) => pathAssetTwistAxis(points, index, script.closed));
  const twisted = plain.map((up, index) =>
    up.clone().applyAxisAngle(axes[index]!, THREE.MathUtils.degToRad(tilts[index] ?? 0)),
  );
  return { points, axes, plain, twisted };
}

/**
 * Returns the way a sampled path runs at one sample: halfway between the ways
 * in and out, as a sweep's ring faces.
 *
 * @param points Samples.
 * @param index Sample index.
 * @param closed Whether the path loops.
 * @returns Unit direction.
 */
function pathAssetTwistAxis(points: readonly THREE.Vector3[], index: number, closed: boolean): THREE.Vector3 {
  const count = points.length;
  const before = closed || index > 0 ? points[(index - 1 + count) % count]! : null;
  const after = closed || index < count - 1 ? points[(index + 1) % count]! : null;
  const into = before ? points[index]!.clone().sub(before).normalize() : new THREE.Vector3();
  const out = after ? after.clone().sub(points[index]!).normalize() : new THREE.Vector3();
  const axis = into.add(out);
  return axis.lengthSq() > 1e-12 ? axis.normalize() : out.lengthSq() > 0 ? out : new THREE.Vector3(1, 0, 0);
}
