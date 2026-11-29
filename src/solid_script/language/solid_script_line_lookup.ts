import * as THREE from 'three';
import type { SolidScriptLookupItem } from './solid_script_element_lookup.js';

/** Most points along one line a line lookup reads before it gives up. */
const SOLID_SCRIPT_LINE_SAMPLES_MAX = 8192;

/** How far a point may be from a line and still be on it, in metres. */
const SOLID_SCRIPT_LINE_REACH = 1e-5;

/** Items filed in one cube, with whether they are in rising order. */
interface SolidScriptLineCell<T> {
  items: SolidScriptLookupItem<T>[];
  rising: boolean;
}

/** From and to cube numbers along X, Y and Z. */
type SolidScriptLineRanges = [[number, number], [number, number], [number, number]];

/**
 * Points filed in cubes so that finding those within a tiny reach of a line
 * reads only the cubes of points every half cube along it: each point is also
 * filed in every cube within a quarter cube and the reach of it.
 */
export class SolidScriptLineLookup<T> {
  private readonly cells = new Map<number, SolidScriptLineCell<T>>();
  /**
   * Points not made of numbers, or too far out for whole cube numbers, looked
   * at every time.
   */
  private readonly loose: SolidScriptLineCell<T> = { items: [], rising: true };
  private readonly low = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly high = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  private readonly margin: number;

  /** @param edge Edge of the cubes, in metres; far wider than the reach. */
  constructor(readonly edge: number) {
    this.margin = edge / 4 + SOLID_SCRIPT_LINE_REACH * 2;
  }

  /**
   * Starts a lookup with cubes a part of the size of some points.
   *
   * @param points Points that give the size.
   * @param parts Cubes across the size.
   * @returns Empty lookup.
   */
  static around<T>(points: readonly THREE.Vector3[], parts: number): SolidScriptLineLookup<T> {
    const box = new THREE.Box3().setFromPoints(points as THREE.Vector3[]);
    const size = box.getSize(new THREE.Vector3()).length() / parts;
    return new SolidScriptLineLookup<T>(Number.isFinite(size) ? Math.max(size, 1e-3) : 1);
  }

  /**
   * Files an item at a point, in every cube within the margin of it.
   *
   * @param point Point.
   * @param item Item.
   * @param order Place of the item in the caller's order.
   */
  add(point: THREE.Vector3, item: T, order: number): void {
    const ranges = this.ranges(point, this.margin);
    if (!ranges) return SolidScriptLineLookup.file(this.loose, { item, order });
    this.low.min(point);
    this.high.max(point);
    const [[x0, x1], [y0, y1], [z0, z1]] = ranges;
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const key = SolidScriptLineLookup.key(x, y, z);
          const cell = this.cells.get(key);
          if (cell) SolidScriptLineLookup.file(cell, { item, order });
          else this.cells.set(key, { items: [{ item, order }], rising: true });
        }
  }

  /**
   * Adds an item to a cube, noting when it breaks the rising order.
   *
   * @param cell Cube.
   * @param filed Item and place.
   */
  private static file<T>(cell: SolidScriptLineCell<T>, filed: SolidScriptLookupItem<T>): void {
    const last = cell.items[cell.items.length - 1];
    if (last && !(last.order < filed.order)) cell.rising = false;
    cell.items.push(filed);
  }

  /**
   * The item first in order that passes a test among the items filed in the
   * cubes of points along a line, and every loose item; the test decides what
   * counts as on the line.
   *
   * @param start A point on the line.
   * @param direction Unit direction of the line.
   * @param accepts Test an item must pass.
   * @returns Item, undefined when none passes, or null when the line cannot be
   *   looked up and the caller must look at every item.
   */
  first(start: THREE.Vector3, direction: THREE.Vector3, accepts: (item: T) => boolean): T | undefined | null {
    if (!(Math.abs(direction.length() - 1) < 1e-9) || !this.ranges(start, 0)) return null;
    const span = this.span(start, direction);
    const found: { best?: SolidScriptLookupItem<T> } = {};
    if (span && !this.walk(start, direction, span, (cell) => SolidScriptLineLookup.firstIn(cell, accepts, found)))
      return null;
    SolidScriptLineLookup.firstIn(this.loose, accepts, found);
    return found.best?.item;
  }

  /**
   * Visits the cube of each point every half cube along a stretch of a line,
   * once for each run of points in the same cube.
   *
   * @param start A point on the line.
   * @param direction Unit direction of the line.
   * @param span From and to along the line.
   * @param visit Called with the items filed in each cube.
   * @returns False when the stretch is too long or its cubes are not whole
   *   numbers.
   */
  private walk(
    start: THREE.Vector3,
    direction: THREE.Vector3,
    span: [number, number],
    visit: (cell: SolidScriptLineCell<T>) => void,
  ): boolean {
    const step = this.edge / 2;
    const [from, to] = span;
    if (!((to - from) / step <= SOLID_SCRIPT_LINE_SAMPLES_MAX)) return false;
    const at = (along: number): THREE.Vector3 => start.clone().addScaledVector(direction, along);
    if (!this.ranges(at(from - step), 0) || !this.ranges(at(to + 2 * step), 0)) return false;
    let last = Number.NaN;
    for (let along = from; along <= to + step; along += step) {
      const x = Math.floor((start.x + direction.x * along) / this.edge);
      const y = Math.floor((start.y + direction.y * along) / this.edge);
      const key = SolidScriptLineLookup.key(x, y, Math.floor((start.z + direction.z * along) / this.edge));
      if (key === last) continue;
      last = key;
      const cell = this.cells.get(key);
      if (cell) visit(cell);
    }
    return true;
  }

  /**
   * Keeps the item lowest in order that passes a test, reading a cube in its
   * order once it is sorted so the read stops at the first that passes.
   *
   * @param cell Cube, sorted by order here when it is not.
   * @param accepts Test an item must pass.
   * @param found Lowest item so far, changed.
   */
  private static firstIn<T>(
    cell: SolidScriptLineCell<T>,
    accepts: (item: T) => boolean,
    found: { best?: SolidScriptLookupItem<T> },
  ): void {
    if (!cell.rising) cell.items.sort((a, b) => a.order - b.order);
    cell.rising = true;
    for (const filed of cell.items) {
      if (found.best && !(filed.order < found.best.order)) return;
      if (accepts(filed.item)) return void (found.best = filed);
    }
  }

  /**
   * From and to along a line where it is inside the box of the filed points
   * widened by a cube.
   *
   * @param start A point on the line.
   * @param direction Unit direction of the line.
   * @returns From and to, or undefined when the line misses the box.
   */
  private span(start: THREE.Vector3, direction: THREE.Vector3): [number, number] | undefined {
    let [from, to] = [-Infinity, Infinity];
    for (let axis = 0; axis < 3; axis++) {
      const low = this.low.getComponent(axis) - this.edge;
      const high = this.high.getComponent(axis) + this.edge;
      const [origin, step] = [start.getComponent(axis), direction.getComponent(axis)];
      if (step === 0 && (origin < low || origin > high)) return undefined;
      if (step === 0) continue;
      const [a, b] = [(low - origin) / step, (high - origin) / step];
      [from, to] = [Math.max(from, Math.min(a, b)), Math.min(to, Math.max(a, b))];
    }
    return from <= to ? [from, to] : undefined;
  }

  /**
   * Cube numbers along each axis that a box around a point touches, padded for
   * rounding.
   *
   * @param point Point.
   * @param reach Half the edge of the box.
   * @returns From and to cube numbers per axis, or undefined when they are not
   *   whole numbers.
   */
  private ranges(point: THREE.Vector3, reach: number): SolidScriptLineRanges | undefined {
    const ranges = point.toArray().map((value): [number, number] => {
      const padded = reach + 1e-9 * (1 + Math.abs(value));
      return [Math.floor((value - padded) / this.edge), Math.floor((value + padded) / this.edge)];
    });
    return ranges.every(([from, to]) => Number.isSafeInteger(from) && Number.isSafeInteger(to) && to - from <= 2)
      ? (ranges as SolidScriptLineRanges)
      : undefined;
  }

  /**
   * Number for a cube; cubes may share a number, which only adds items to read.
   *
   * @param x Cube number along X.
   * @param y Cube number along Y.
   * @param z Cube number along Z.
   * @returns Key.
   */
  private static key(x: number, y: number, z: number): number {
    return (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791)) >>> 0;
  }
}
