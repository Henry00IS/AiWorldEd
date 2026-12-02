import type * as THREE from 'three';
import { CSG_BOUND_RELATIVE_SLACK, type CsgPolygonBounds } from './csg_polygon_bounds.js';

/** A point in space, as plain numbers. */
export interface CsgBspSkipPoint {
  x: number;
  y: number;
  z: number;
}

/**
 * Ball that lies strictly on one side of every plane along a run of BSP nodes
 * (a spine: a node, then its child on that side, then that child's child on the
 * same side, and so on). A polygon whose bounding sphere fits inside the ball
 * gets the same class at every node of the run, so a walk can skip the run.
 */
export class CsgBspSkipRegion {
  private readonly center: CsgBspSkipPoint;
  private readonly clearance: number;
  private readonly largestConstant: number;
  private readonly reach: number;

  /**
   * Creates the region of one node from the region of the rest of its spine.
   *
   * @param center Ball center shared by the whole spine.
   * @param normal Plane normal of the node.
   * @param constant Plane constant of the node.
   * @param side 1 for the front side of every plane, -1 for the back side.
   * @param rest Region of the spine below the node, or null at its end.
   * @param epsilon Plane thickness of the nodes.
   */
  constructor(
    center: CsgBspSkipPoint,
    normal: THREE.Vector3,
    constant: number,
    side: number,
    rest: CsgBspSkipRegion | null,
    epsilon: number,
  ) {
    this.center = center;
    const ownClearance = side * (normal.x * center.x + normal.y * center.y + normal.z * center.z - constant);
    this.clearance = rest ? Math.min(ownClearance, rest.clearance) : ownClearance;
    this.largestConstant = rest ? Math.max(Math.abs(constant), rest.largestConstant) : Math.abs(constant);
    const scale = 1 + this.largestConstant + Math.abs(center.x) + Math.abs(center.y) + Math.abs(center.z);
    this.reach = this.clearance - epsilon - CSG_BOUND_RELATIVE_SLACK * scale;
  }

  /**
   * Whether a polygon lies strictly on the region's side of every plane along
   * the spine, past the plane thickness and any rounding.
   *
   * @param bounds Bounding sphere of the polygon.
   * @returns True when every corner of the polygon is inside the ball.
   */
  contains(bounds: CsgPolygonBounds): boolean {
    const room = this.reach - bounds.radius - bounds.slack;
    if (room <= 0) return false;
    const dx = bounds.centerX - this.center.x;
    const dy = bounds.centerY - this.center.y;
    const dz = bounds.centerZ - this.center.z;
    return dx * dx + dy * dy + dz * dz < room * room;
  }
}
