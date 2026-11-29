import * as THREE from 'three';
import type { SolidScriptPoint2 } from './solid_script_polygon.js';

/**
 * Lays the points of a closed Path in the 2D drawing plane from the plane it
 * lies in: a path on the ground keeps X and runs its depth to the back as Y, an
 * XY path keeps X and Y, a YZ path maps Z and Y, and a tilted path uses an
 * orthonormal basis in its plane. The corners turn counter-clockwise.
 *
 * @param points Sampled points in script space.
 * @returns Corners in the drawing plane.
 */
export function solidScriptPathFlat(points: readonly THREE.Vector3[]): SolidScriptPoint2[] {
  const normal = solidScriptPathLoopNormal(points);
  const length = normal.length();
  if (length < 1e-12)
    throw new Error('this Path encloses nothing to fill; give it corners that do not all lie on one line');
  const [x, y, z] = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)];
  const flat =
    Math.max(x, y, z) >= length * (1 - 1e-6)
      ? points.map((point): SolidScriptPoint2 =>
          y >= x && y >= z ? [point.x, -point.z] : z >= x ? [point.x, point.y] : [point.z, point.y],
        )
      : solidScriptPathFlatTilted(points, normal.clone().divideScalar(length));
  return THREE.ShapeUtils.isClockWise(flat.map(([u, v]) => new THREE.Vector2(u, v))) ? flat.reverse() : flat;
}

/**
 * Works out the summed normal of a loop of points by Newell's method, whose
 * length is zero when the points lie on one line.
 *
 * @param loop Points of the loop.
 * @returns Normal, not made unit length.
 */
export function solidScriptPathLoopNormal(loop: readonly THREE.Vector3[]): THREE.Vector3 {
  const normal = new THREE.Vector3();
  loop.forEach((point, index) => {
    const next = loop[(index + 1) % loop.length] ?? point;
    normal.x += (point.y - next.y) * (point.z + next.z);
    normal.y += (point.z - next.z) * (point.x + next.x);
    normal.z += (point.x - next.x) * (point.y + next.y);
  });
  return normal;
}

/**
 * Lays points of a tilted plane flat with an orthonormal basis in the plane.
 *
 * @param points Points in script space.
 * @param unit Unit normal of their plane.
 * @returns Points in the drawing plane.
 */
function solidScriptPathFlatTilted(points: readonly THREE.Vector3[], unit: THREE.Vector3): SolidScriptPoint2[] {
  const ref = Math.abs(unit.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const uAxis = new THREE.Vector3().crossVectors(ref, unit).normalize();
  const vAxis = new THREE.Vector3().crossVectors(unit, uAxis).normalize();
  return points.map((point): SolidScriptPoint2 => [point.dot(uAxis), point.dot(vAxis)]);
}

/**
 * Drops points of a closed path that repeat the point before them, the last one
 * included when it lands back on the first, as a full Arc does.
 *
 * @param points Points in order.
 * @returns Points without repeats.
 */
export function solidScriptPathLoopOpen(points: readonly THREE.Vector3[]): THREE.Vector3[] {
  return points.filter((point, index) => {
    const before = points[index === 0 ? points.length - 1 : index - 1];
    return points.length < 2 || !before || before.distanceTo(point) > 1e-9;
  });
}
