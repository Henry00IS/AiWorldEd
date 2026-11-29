import * as THREE from 'three';

/**
 * Edge of the cubes points are filed in, in metres; wider than any lookup
 * reach.
 */
const SOLID_SCRIPT_POINT_GRID_CELL = 1e-4;

/**
 * Height of the slices planes are filed in by their distance from the origin,
 * in metres.
 */
const SOLID_SCRIPT_PLANE_SLICE = 0.01;

/**
 * Most slices one plane lookup reads before it gives up and lets the caller
 * look at every face.
 */
const SOLID_SCRIPT_PLANE_SLICES_MAX = 64;

/**
 * How far apart two unit directions can be when their dot product is above the
 * sameness bound of 0.9999, padded for rounding.
 */
const SOLID_SCRIPT_PLANE_TURN_MAX = 0.0142;

/** A plane a face lies on, with the outline the face had when its id was made. */
export interface SolidScriptElementLookupPlane {
  normal: THREE.Vector3;
  corners: THREE.Vector3[];
}

/** One filed item with its place in the order the caller looks at items. */
export interface SolidScriptLookupItem<T> {
  item: T;
  order: number;
}

/**
 * Points filed in small cubes, so finding the items within a tiny reach of a
 * point reads a cube or a few instead of every item.
 */
export class SolidScriptPointGrid<T> {
  private readonly cells = new Map<string, SolidScriptLookupItem<T>[]>();

  /** @param edge Edge of the cubes, in metres; wider than any lookup reach. */
  constructor(readonly edge: number = SOLID_SCRIPT_POINT_GRID_CELL) {}

  /**
   * Files an item at a point.
   *
   * @param point Point.
   * @param item Item.
   * @param order Place of the item in the caller's order.
   */
  add(point: THREE.Vector3, item: T, order: number): void {
    const key = SolidScriptPointGrid.key(this.cell(point.x), this.cell(point.y), this.cell(point.z));
    const cell = this.cells.get(key);
    if (cell) cell.push({ item, order });
    else this.cells.set(key, [{ item, order }]);
  }

  /**
   * The item first in order among those filed in the cubes a reach around a
   * point touches that pass a test; the test decides how near counts.
   *
   * @param point Point.
   * @param reach Reach in metres, far below the cube edge.
   * @param accepts Test an item must pass.
   * @returns Item, or undefined.
   */
  first(point: THREE.Vector3, reach: number, accepts: (item: T) => boolean): T | undefined {
    return this.firstFiled(point, reach, accepts)?.item;
  }

  /**
   * Like first, with the item's place in the caller's order.
   *
   * @param point Point.
   * @param reach Reach in metres, far below the cube edge.
   * @param accepts Test an item must pass.
   * @returns Item and place, or undefined.
   */
  firstFiled(point: THREE.Vector3, reach: number, accepts: (item: T) => boolean): SolidScriptLookupItem<T> | undefined {
    let best: SolidScriptLookupItem<T> | undefined;
    this.each(point, reach, (filed) => {
      if ((!best || filed.order < best.order) && accepts(filed.item)) best = filed;
    });
    return best;
  }

  /**
   * Visits every item filed in the cubes a reach around a point touches.
   *
   * @param point Point.
   * @param reach Reach in metres, far below the cube edge.
   * @param visit Called with each item and its place.
   */
  each(point: THREE.Vector3, reach: number, visit: (filed: SolidScriptLookupItem<T>) => void): void {
    for (const x of this.cellsAround(point.x, reach))
      for (const y of this.cellsAround(point.y, reach))
        for (const z of this.cellsAround(point.z, reach)) this.cellEach(x, y, z, visit);
  }

  /**
   * Visits every item filed in one cube.
   *
   * @param x Cube number along X.
   * @param y Cube number along Y.
   * @param z Cube number along Z.
   * @param visit Called with each item and its place.
   */
  cellEach(x: number, y: number, z: number, visit: (filed: SolidScriptLookupItem<T>) => void): void {
    for (const filed of this.cells.get(SolidScriptPointGrid.key(x, y, z)) ?? []) visit(filed);
  }

  /**
   * Cube number along one axis.
   *
   * @param value Coordinate.
   * @returns Cube number; not a number for a coordinate that is not one.
   */
  cell(value: number): number {
    return Math.floor(value / this.edge);
  }

  /**
   * Cube numbers along one axis that a reach around a coordinate touches,
   * padded for rounding. Where whole cube numbers run out, points that close
   * share the coordinate, so its own cube is enough.
   *
   * @param value Coordinate.
   * @param reach Reach in metres.
   * @returns Cube numbers.
   */
  private cellsAround(value: number, reach: number): number[] {
    const low = this.cell(value - 2 * reach);
    const high = this.cell(value + 2 * reach);
    if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || high - low > 2) return [this.cell(value)];
    const cells: number[] = [];
    for (let cell = low; cell <= high; cell++) cells.push(cell);
    return cells;
  }

  /**
   * Key of a cube.
   *
   * @param x Cube number along X.
   * @param y Cube number along Y.
   * @param z Cube number along Z.
   * @returns Key.
   */
  private static key(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }
}

/**
 * Held faces filed by plane and outline, so finding the held face a face read
 * now belongs to looks at the few faces that can match instead of every one.
 */
export class SolidScriptFacePlaneLookup<T> {
  /** Held faces by the first corner of their outline. */
  private readonly outlines = new SolidScriptPointGrid<T>();
  /** Held faces by the slice their plane's distance from the origin falls in. */
  private readonly slices = new Map<number, SolidScriptLookupItem<T>[]>();
  /** Held faces whose plane is not made of numbers, looked at every time. */
  private readonly loose: SolidScriptLookupItem<T>[] = [];
  /** Whether every slice and the loose list were filed in rising order. */
  private rising = true;

  /**
   * Files a held face.
   *
   * @param plane Its plane and outline.
   * @param item Held face.
   * @param order Place in the caller's list.
   */
  add(plane: SolidScriptElementLookupPlane, item: T, order: number): void {
    const corner = plane.corners[0];
    const distance = corner ? plane.normal.dot(corner) : Number.NaN;
    if (!corner || !Number.isFinite(distance)) return this.file(this.loose, { item, order });
    this.outlines.add(corner, item, order);
    const slice = Math.floor(distance / SOLID_SCRIPT_PLANE_SLICE);
    const list = this.slices.get(slice);
    if (list) this.file(list, { item, order });
    else this.slices.set(slice, [{ item, order }]);
  }

  /**
   * Adds a filed face to a list, noting when it breaks the rising order.
   *
   * @param list Slice or loose list.
   * @param filed Filed face.
   */
  private file(list: SolidScriptLookupItem<T>[], filed: SolidScriptLookupItem<T>): void {
    const last = list[list.length - 1];
    if (last && !(last.order < filed.order)) this.rising = false;
    list.push(filed);
  }

  /**
   * The held face first in order whose outline matches a face's corners and
   * that it lies on.
   *
   * @param corners Corners of the face read now.
   * @param matches Plane and outline test.
   * @returns Held face, or undefined.
   */
  outlineFirst(corners: readonly THREE.Vector3[], matches: (item: T) => boolean): T | undefined {
    let best: SolidScriptLookupItem<T> | undefined;
    const take = (filed: SolidScriptLookupItem<T>): void => {
      if ((!best || filed.order < best.order) && matches(filed.item)) best = filed;
    };
    for (const corner of corners) {
      const found = this.outlines.firstFiled(corner, 1e-6, matches);
      if (found) take(found);
    }
    for (const filed of this.loose) take(filed);
    return best?.item;
  }

  /**
   * The held face first in order whose plane a face lies on, or null when the
   * face is too far out or not made of numbers and every held face must be
   * looked at instead.
   *
   * @param center Middle of the face read now.
   * @param normal Unit direction of the face read now.
   * @param holds Plane test.
   * @returns Held face, undefined when none, or null.
   */
  planeFirst(center: THREE.Vector3, normal: THREE.Vector3, holds: (item: T) => boolean): T | undefined | null {
    const along = center.dot(normal);
    const reach = 1e-5 + center.length() * SOLID_SCRIPT_PLANE_TURN_MAX + 1e-9 * (1 + Math.abs(along));
    const low = Math.floor((along - reach) / SOLID_SCRIPT_PLANE_SLICE);
    const high = Math.floor((along + reach) / SOLID_SCRIPT_PLANE_SLICE);
    if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || high - low > SOLID_SCRIPT_PLANE_SLICES_MAX)
      return null;
    let best = SolidScriptFacePlaneLookup.firstIn(this.loose, holds, this.rising);
    for (let slice = low; slice <= high; slice++) {
      const found = SolidScriptFacePlaneLookup.firstIn(this.slices.get(slice) ?? [], holds, this.rising);
      if (found && (!best || found.order < best.order)) best = found;
    }
    return best?.item;
  }

  /**
   * The item of a list lowest in the caller's order that passes a test.
   *
   * @param list Items.
   * @param holds Test.
   * @param rising Whether the list is in rising order, so the first that passes
   *   is lowest.
   * @returns Item with its place, or undefined.
   */
  private static firstIn<T>(
    list: readonly SolidScriptLookupItem<T>[],
    holds: (item: T) => boolean,
    rising: boolean,
  ): SolidScriptLookupItem<T> | undefined {
    let best: SolidScriptLookupItem<T> | undefined;
    for (const filed of list) {
      if (best && !(filed.order < best.order)) continue;
      if (!holds(filed.item)) continue;
      if (rising) return filed;
      best = filed;
    }
    return best;
  }
}

/**
 * Tells whether two lists of lists are the same lists in the same order.
 *
 * @param a Lists.
 * @param b Lists.
 * @returns True when they are.
 */
export function solidScriptLookupListsSame(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((list, index) => list === b[index]);
}

/**
 * Keeps the items no earlier kept item is nearer to than the reach, in order.
 *
 * @param items Items.
 * @param at Position of an item.
 * @param reach Distance under which items are the same, far below 1e-4.
 * @returns Kept items.
 */
export function solidScriptLookupUnique<T>(items: readonly T[], at: (item: T) => THREE.Vector3, reach: number): T[] {
  const kept: T[] = [];
  const filed = new SolidScriptPointGrid<T>();
  for (const item of items) {
    const point = at(item);
    const near = (known: T): boolean => at(known).distanceTo(point) < reach;
    if (filed.first(point, reach, near) !== undefined) continue;
    filed.add(point, item, kept.length);
    kept.push(item);
  }
  return kept;
}

/**
 * Dot product of the offset from one point to another with a direction, without
 * making new vectors.
 *
 * @param to Point the offset goes to.
 * @param from Point the offset starts at.
 * @param direction Direction.
 * @returns Dot product.
 */
export function solidScriptLookupOffsetDot(to: THREE.Vector3, from: THREE.Vector3, direction: THREE.Vector3): number {
  return (to.x - from.x) * direction.x + (to.y - from.y) * direction.y + (to.z - from.z) * direction.z;
}

/**
 * Distance of a point from a line, without making new vectors.
 *
 * @param point Point.
 * @param start A point on the line.
 * @param direction Unit direction of the line.
 * @returns Distance.
 */
export function solidScriptLookupLineAway(
  point: THREE.Vector3,
  start: THREE.Vector3,
  direction: THREE.Vector3,
): number {
  const along = solidScriptLookupOffsetDot(point, start, direction);
  const x = point.x - start.x - direction.x * along;
  const y = point.y - start.y - direction.y * along;
  const z = point.z - start.z - direction.z * along;
  return Math.sqrt(x * x + y * y + z * z);
}
