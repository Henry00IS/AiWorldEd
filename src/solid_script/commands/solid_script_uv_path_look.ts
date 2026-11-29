import * as THREE from 'three';
import type { ModifierStackSweepCell } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_primitive_sweep.js';
import { SurfaceUvMatrix } from '@/texture/uv_matrix/surface_uv_matrix.js';

/**
 * How the texture of a face that follows a path is laid, besides the path
 * itself.
 */
export interface SolidScriptUvPathLook {
  /** True makes every side face start its own texture across at the edge. */
  side: boolean;
  /**
   * True keeps walls upright and level along the path, so rising tiles stay
   * square.
   */
  upright: boolean;
  /** Point flat faces start their texture from; none uses the lowest box corner. */
  origin?: THREE.Vector3 | undefined;
}

/** Edges whose direction is this close to up are walls. */
const SOLID_SCRIPT_UV_PATH_WALL = 0.999;

/** Shortest level step, in repeats, that still has a direction. */
const SOLID_SCRIPT_UV_PATH_LEVEL = 1e-9;

/** Straight up, which a wall's V follows. */
const SOLID_SCRIPT_UV_PATH_UP = new THREE.Vector3(0, 1, 0);

/**
 * Re-lays the texture of one side face the way the options ask: a wall keeps
 * its texture level along the path and straight up, and a face that starts its
 * own texture runs U the way the path goes with V starting at the edge nearest
 * the start of its direction.
 *
 * @param uv Mapping the sweep gave the face, already carried on from the solid
 *   before.
 * @param cell Cross-sections of the solid.
 * @param edge Cross-section edge of the face.
 * @param normal Outward face normal.
 * @param look What to change.
 * @param started How far the level texture has run along each edge before this
 *   solid.
 * @returns The mapping.
 */
export function solidScriptUvPathLookFace(
  uv: SurfaceUvMatrix,
  cell: ModifierStackSweepCell,
  edge: number,
  normal: THREE.Vector3,
  look: SolidScriptUvPathLook,
  started: readonly number[],
): SurfaceUvMatrix {
  const from = solidScriptUvPathMiddle(cell.start, edge);
  const to = solidScriptUvPathMiddle(cell.end, edge);
  const wall = Math.abs(uv.v.y) > SOLID_SCRIPT_UV_PATH_WALL * Math.hypot(uv.v.x, uv.v.y, uv.v.z);
  if (!wall) return look.side ? solidScriptUvPathOwnStart(uv, cell, edge, normal, from, to) : uv;
  const level = look.upright ? solidScriptUvPathLevelWall(from, to, normal, started[edge] ?? 0, uv) : uv;
  return look.side ? solidScriptUvPathWallStart(level, cell, edge, to.sub(from)) : level;
}

/**
 * How far the middle of an edge runs level, without rising, across a cell.
 *
 * @param cell Cross-sections of the solid.
 * @param edge Cross-section edge.
 * @returns Level length in repeats.
 */
export function solidScriptUvPathLevelRun(cell: ModifierStackSweepCell, edge: number): number {
  const from = solidScriptUvPathMiddle(cell.start, edge);
  const to = solidScriptUvPathMiddle(cell.end, edge);
  return Math.hypot(to.x - from.x, to.z - from.z);
}

/**
 * Lays a wall's U along the level direction of the path, V staying straight up.
 *
 * @param from Middle of the edge where the solid starts.
 * @param to Middle of the edge where it ends.
 * @param normal Outward face normal.
 * @param started Level run along this edge before this solid.
 * @param uv Mapping the sweep gave, whose V is kept.
 * @returns The wall, or the mapping as it was when the path here goes straight
 *   up.
 */
function solidScriptUvPathLevelWall(
  from: THREE.Vector3,
  to: THREE.Vector3,
  normal: THREE.Vector3,
  started: number,
  uv: SurfaceUvMatrix,
): SurfaceUvMatrix {
  const level = new THREE.Vector3(to.x - from.x, 0, to.z - from.z);
  const run = level.length();
  if (run <= SOLID_SCRIPT_UV_PATH_LEVEL) return uv;
  level.divideScalar(run);
  const flip = new THREE.Vector3().crossVectors(level, SOLID_SCRIPT_UV_PATH_UP).dot(normal) < 0 ? -1 : 1;
  const row = new THREE.Vector4(level.x * flip, 0, level.z * flip, flip * (started - level.dot(from)));
  return new SurfaceUvMatrix(row, uv.v.clone());
}

/**
 * Makes a wall start its own texture: U runs the way the path goes and V starts
 * at 0 on the lowest corner of the face, still running up.
 *
 * @param uv Mapping of the wall.
 * @param cell Cross-sections of the solid.
 * @param edge Cross-section edge of the face.
 * @param along Direction from the start of the edge to its end.
 * @returns Mapping.
 */
function solidScriptUvPathWallStart(
  uv: SurfaceUvMatrix,
  cell: ModifierStackSweepCell,
  edge: number,
  along: THREE.Vector3,
): SurfaceUvMatrix {
  const low = solidScriptUvPathNear(cell, edge, new THREE.Vector3(uv.v.x, uv.v.y, uv.v.z));
  const u = solidScriptUvPathForward(uv.u, along);
  return new SurfaceUvMatrix(u, new THREE.Vector4(uv.v.x, uv.v.y, uv.v.z, -low));
}

/**
 * Makes U run the way the path goes and V start at 0 on the near side of the
 * face, whichever way that turns V.
 *
 * @param uv Mapping the sweep gave.
 * @param cell Cross-sections of the solid.
 * @param edge Cross-section edge of the face.
 * @param normal Outward face normal.
 * @param from Middle of the edge where the solid starts.
 * @param to Middle of the edge where it ends.
 * @returns Mapping.
 */
function solidScriptUvPathOwnStart(
  uv: SurfaceUvMatrix,
  cell: ModifierStackSweepCell,
  edge: number,
  normal: THREE.Vector3,
  from: THREE.Vector3,
  to: THREE.Vector3,
): SurfaceUvMatrix {
  const along = to.clone().sub(from).normalize();
  const across = new THREE.Vector3(uv.v.x, uv.v.y, uv.v.z);
  const scale = across.length();
  if (!(scale > 0)) return uv;
  const flip = new THREE.Vector3().crossVectors(along, across.clone().divideScalar(scale)).dot(normal) < 0 ? -1 : 1;
  const through = across.multiplyScalar(flip);
  const near = solidScriptUvPathNear(cell, edge, through);
  const u = solidScriptUvPathForward(uv.u, along);
  return new SurfaceUvMatrix(u, new THREE.Vector4(through.x, through.y, through.z, -near));
}

/**
 * The least a V row gives over the four corners of the face an edge sweeps,
 * which is where the texture starts.
 *
 * @param cell Cross-sections of the solid.
 * @param edge Cross-section edge of the face.
 * @param row Direction of V.
 * @returns Least dot product of the row with a corner.
 */
function solidScriptUvPathNear(cell: ModifierStackSweepCell, edge: number, row: THREE.Vector3): number {
  const next = (edge + 1) % cell.start.length;
  return Math.min(
    ...[cell.start[edge], cell.start[next], cell.end[edge], cell.end[next]].map((corner) => row.dot(corner!)),
  );
}

/**
 * A U row turned, if need be, to run the way the path goes.
 *
 * @param row U row of the mapping.
 * @param along Direction the path goes.
 * @returns U row running forward.
 */
function solidScriptUvPathForward(row: THREE.Vector4, along: THREE.Vector3): THREE.Vector4 {
  const dot = row.x * along.x + row.y * along.y + row.z * along.z;
  return dot < 0 ? row.clone().multiplyScalar(-1) : row.clone();
}

/**
 * Middle of one edge of a cross-section.
 *
 * @param ring Cross-section corners.
 * @param edge Edge index.
 * @returns Middle point.
 */
export function solidScriptUvPathMiddle(ring: readonly THREE.Vector3[], edge: number): THREE.Vector3 {
  const next = ring[(edge + 1) % ring.length] ?? ring[edge]!;
  return ring[edge]!.clone().add(next).multiplyScalar(0.5);
}
