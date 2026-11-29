import * as THREE from 'three';
import { solidScriptPathFlat, solidScriptPathLoopNormal, solidScriptPathLoopOpen } from './solid_script_path_flat.js';
import { solidScriptPathSample } from './solid_script_path_model.js';
import { solidScriptPolygonArea, type SolidScriptPoint2 } from './solid_script_polygon.js';
import type { SolidScriptValue } from './solid_script_value.js';
import { SolidScriptPathElement, solidScriptValueText } from './solid_script_value.js';
import { solidScriptVectorOfNumbers } from './solid_script_vector.js';

/**
 * Reads the points of a points field one value at a time, keeping the x, y, z
 * points it met so a flat outline drawn tilted in 3D can be laid flat.
 */
class SolidScriptFieldPointsReader {
  /** Points read so far. */
  readonly points: number[][] = [];

  /** Every point read so far that was written with three numbers. */
  readonly three: THREE.Vector3[] = [];

  /**
   * Starts a reader.
   *
   * @param size 2 for x, y outlines, 3 for x, y, z points.
   */
  constructor(readonly size: 2 | 3) {}

  /**
   * Makes the mistake for a value that is no point.
   *
   * @param found Value read.
   * @returns Error.
   */
  wrong(found: SolidScriptValue): Error {
    const example = this.size === 3 ? '[0, 0, 0], [1, 0, 0]' : '[0, 0], [1, 0]';
    return new Error(
      `${solidScriptValueText(found)} is no point; write points as vectors in brackets, such as ${example}`,
    );
  }

  /**
   * Turns numbers into one point of the reader's size.
   *
   * @param numbers Numbers of the point.
   * @param found Value they came from, for the mistake.
   * @returns Point.
   */
  fit(numbers: readonly number[], found: SolidScriptValue): number[] {
    const vector = solidScriptVectorOfNumbers(numbers);
    if (!vector) throw this.wrong(found);
    return vector.slice(0, this.size);
  }

  /**
   * Adds the sampled points of a Path; a flat outline takes a closed Path only.
   *
   * @param value Path.
   */
  path(value: SolidScriptPathElement): void {
    if (this.size === 3) {
      for (const point of solidScriptPathSample(value.path)) this.points.push(this.fit(point, value));
      return;
    }
    if (!value.path.closed) throw new Error('this Path is open; turn on Closed to use it as a 2D shape');
    const sampled = solidScriptPathLoopOpen(
      solidScriptPathSample(value.path).map(([x = 0, y = 0, z = 0]) => new THREE.Vector3(x, y, z)),
    );
    for (const point of solidScriptPathFlat(sampled)) this.points.push(point);
  }

  /**
   * Adds one point written as a vector.
   *
   * @param value Numbers of the point.
   */
  vector(value: number[]): void {
    if (value.length === 3) this.three.push(new THREE.Vector3(value[0], value[1], value[2]));
    this.points.push(this.fit(value, value));
  }

  /**
   * Adds one item of the field: a Path, a point, or a list of points.
   *
   * @param value Item read.
   */
  add(value: SolidScriptValue): void {
    if (value instanceof SolidScriptPathElement) this.path(value);
    else if (solidScriptFieldPointsNumeric(value)) this.vector(value);
    else if (Array.isArray(value))
      for (const entry of value) {
        if (!solidScriptFieldPointsNumeric(entry)) throw this.wrong(entry);
        this.vector(entry);
      }
    else throw this.wrong(value);
  }

  /**
   * Gives the points read; a flat outline whose x, y, z points have no area
   * seen from above but do lie in a tilted plane is laid flat in that plane.
   *
   * @returns Points.
   */
  result(): number[][] {
    if (this.size !== 2 || this.points.length < 3 || this.three.length !== this.points.length) return this.points;
    if (!(Math.abs(solidScriptPolygonArea(this.points as SolidScriptPoint2[])) <= 1e-12)) return this.points;
    const clean = solidScriptPathLoopOpen(this.three);
    if (clean.length < 3 || solidScriptPathLoopNormal(clean).length() < 1e-12) return this.points;
    return solidScriptPathFlat(clean);
  }
}

/**
 * Tells whether a value is one point: a list of numbers that is not empty.
 *
 * @param value Value read.
 * @returns Whether it is a point.
 */
function solidScriptFieldPointsNumeric(value: SolidScriptValue): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.every((entry) => typeof entry === 'number');
}

/**
 * Reads the points of a points field: vectors in brackets separated by commas,
 * a list of them such as [Path], or one point as plain numbers. A point of two
 * numbers has a Z of 0; flat outlines take x and y and ignore z.
 *
 * @param values Items of the field, each read.
 * @param size 2 for x, y outlines, 3 for x, y, z points.
 * @returns Points.
 */
export function solidScriptFieldPoints(values: readonly SolidScriptValue[], size: 2 | 3): number[][] {
  const reader = new SolidScriptFieldPointsReader(size);
  if (values.every((value) => typeof value === 'number')) return [reader.fit(values as number[], [...values])];
  for (const value of values) reader.add(value);
  return reader.result();
}
