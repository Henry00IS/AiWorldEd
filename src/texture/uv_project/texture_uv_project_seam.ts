import * as THREE from 'three';

/** Radial length at or below this, in metres, counts as lying on the axis. */
const TEXTURE_UV_PROJECT_AXIS = 1e-12;

/**
 * One full turn in U, in the same units as the cylinder and sphere projectors:
 * metres of arc at Radius, over Size.
 *
 * @param size Metres covered by one texture repeat.
 * @param radius Radius the repeats are measured at, in metres.
 * @returns The period, or 0 when it would not be a finite positive number.
 */
export function textureUvProjectPeriod(size: number, radius: number): number {
  const period = (2 * Math.PI * radius) / size;
  return Number.isFinite(period) && period > 0 ? period : 0;
}

/**
 * Tells whether a point lies on the axis, so its U around the axis is not
 * defined.
 *
 * @param point Position.
 * @param axis Unit axis.
 * @param center A point on the axis.
 * @returns True when the point is on the axis.
 */
export function textureUvProjectOnAxis(point: THREE.Vector3, axis: THREE.Vector3, center: THREE.Vector3): boolean {
  const relative = point.clone().sub(center);
  return relative.addScaledVector(axis, -relative.dot(axis)).lengthSq() <= TEXTURE_UV_PROJECT_AXIS ** 2;
}

/**
 * Projects a face and makes its U values continuous: corners across the wrap
 * move by a whole number of periods, and corners on the axis take the average U
 * of the other corners. Faces that do not cross the wrap, and have no corner on
 * the axis, stay as they are.
 *
 * @param corners Face corners in order.
 * @param project Mapping of one point.
 * @param period One full turn in U.
 * @param axis Unit axis.
 * @param center A point on the axis.
 * @returns Corner UVs in the same order.
 */
export function textureUvProjectSeamCorners(
  corners: readonly THREE.Vector3[],
  project: (point: THREE.Vector3) => [number, number],
  period: number,
  axis: THREE.Vector3,
  center: THREE.Vector3,
): [number, number][] {
  return textureUvProjectSeamFace(
    corners.map((corner) => textureUvProjectFinite(project(corner))),
    period,
    corners.map((corner) => textureUvProjectOnAxis(corner, axis, center)),
  );
}

/**
 * Makes one face's U values continuous across the wrap, and gives points on the
 * axis the average U of the other corners.
 *
 * @param uvs Corner UVs in order.
 * @param period One full turn in U.
 * @param onAxis True for each corner that lies on the axis.
 * @returns Corner UVs in the same order.
 */
export function textureUvProjectSeamFace(
  uvs: readonly [number, number][],
  period: number,
  onAxis: readonly boolean[],
): [number, number][] {
  const us = textureUvProjectSeamU(
    uvs.map(([u]) => u),
    period,
    onAxis,
  );
  return uvs.map((uv, index) => [us[index] ?? 0, textureUvProjectFinite(uv)[1]]);
}

/**
 * Replaces a non-finite U or V with 0.
 *
 * @param uv Pair.
 * @returns Finite pair.
 */
function textureUvProjectFinite(uv: readonly [number, number]): [number, number] {
  return [Number.isFinite(uv[0]) ? uv[0] : 0, Number.isFinite(uv[1]) ? uv[1] : 0];
}

/**
 * Shifts the U of corners across the wrap, then fills corners on the axis.
 *
 * @param us Corner U values in order.
 * @param period One full turn in U.
 * @param onAxis True for each corner that lies on the axis.
 * @returns U values in the same order.
 */
function textureUvProjectSeamU(us: readonly number[], period: number, onAxis: readonly boolean[]): number[] {
  const body = us.map((u, index) => ({ u, index })).filter((item) => !onAxis[item.index] && Number.isFinite(item.u));
  if (body.length === 0) return us.map(() => 0);
  const shifted = textureUvProjectShiftU(
    body.map((item) => item.u),
    period,
  );
  const average = textureUvProjectAverage(shifted);
  const byIndex = new Map(body.map((item, index) => [item.index, shifted[index] ?? average]));
  return us.map((_, index) => (onAxis[index] ? average : (byIndex.get(index) ?? 0)));
}

/**
 * Shifts each U by a whole number of periods so it stays close to the first.
 *
 * @param us Finite U values of corners not on the axis.
 * @param period One full turn in U.
 * @returns Shifted U values in the same order.
 */
function textureUvProjectShiftU(us: readonly number[], period: number): number[] {
  const reference = us[0];
  if (reference === undefined || !(period > 0)) return [...us];
  return us.map((u) => {
    const tiles = textureUvProjectShiftTiles(u - reference, period);
    const shifted = u - tiles * period;
    return Number.isFinite(shifted) ? shifted : reference;
  });
}

/**
 * Whole periods to move a U toward a reference, tying an exact half-period to
 * no shift so a face that spans half a turn is left alone.
 *
 * @param delta U minus the reference U.
 * @param period One full turn in U.
 * @returns Whole periods to subtract, or 0 when the period is not usable.
 */
function textureUvProjectShiftTiles(delta: number, period: number): number {
  if (!(period > 0) || !Number.isFinite(delta)) return 0;
  const ratio = delta / period;
  if (!Number.isFinite(ratio)) return 0;
  const towardZero = Math.trunc(ratio);
  const fraction = ratio - towardZero;
  if (Math.abs(fraction) <= 0.5) return towardZero;
  return towardZero + Math.sign(fraction);
}

/**
 * Mean of finite numbers, or 0 when there are none.
 *
 * @param values Numbers.
 * @returns Mean.
 */
function textureUvProjectAverage(values: readonly number[]): number {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return 0;
  return finite.reduce((total, value) => total + value, 0) / finite.length;
}
