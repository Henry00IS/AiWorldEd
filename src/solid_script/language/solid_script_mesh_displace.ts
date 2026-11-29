import * as THREE from 'three';
import { solidScriptMeshPointNormals, type SolidScriptShapeMesh } from './solid_script_mesh.js';
import { SolidScriptMeshPatchGraph, type SolidScriptMeshPackedLists } from './solid_script_mesh_patch_graph.js';

/**
 * How far around a point, as a multiple of how far it moves, the surface is
 * looked at to choose the way it moves.
 */
const SOLID_SCRIPT_DISPLACE_REACH_PER_DISTANCE = 4;

/**
 * Fewest patches across a point's reach, which picks how coarse a graph it may
 * use.
 */
const SOLID_SCRIPT_DISPLACE_PATCHES_PER_REACH = 2;

/** Patch count at or below which a graph is too coarse to be joined further. */
const SOLID_SCRIPT_DISPLACE_COARSEST_PATCHES = 6;

/** Most graphs of one mesh, each patch twice as wide as in the one before. */
const SOLID_SCRIPT_DISPLACE_LEVELS_MAX = 64;

/** One graph of a mesh's surface, with what a walk over it needs. */
class SolidScriptMeshPushLevel {
  readonly seen: Int32Array;
  readonly queue: Int32Array;
  private lists: SolidScriptMeshPackedLists | null = null;

  /**
   * Prepares walks over a graph.
   *
   * @param graph Graph.
   * @param spread How far from its center a patch's faces may lie, in metres.
   */
  constructor(
    readonly graph: SolidScriptMeshPatchGraph,
    readonly spread: number,
  ) {
    this.seen = new Int32Array(graph.patchCount).fill(-1);
    this.queue = new Int32Array(graph.patchCount);
  }

  /**
   * Queues a patch once per point.
   *
   * @param patch Patch number.
   * @param pointIndex Point being looked around.
   * @param queued Patches queued so far.
   * @returns Patches queued now.
   */
  queueOne(patch: number, pointIndex: number, queued: number): number {
    if (this.seen[patch] === pointIndex) return queued;
    this.seen[patch] = pointIndex;
    this.queue[queued] = patch;
    return queued + 1;
  }

  /**
   * Queues the patches next to a patch that are not queued yet.
   *
   * @param patch Patch number.
   * @param pointIndex Point being looked around.
   * @param queued Patches queued so far.
   * @returns Patches queued now.
   */
  queueAround(patch: number, pointIndex: number, queued: number): number {
    const { seen, queue } = this;
    const { starts, items } = (this.lists ??= this.graph.neighbours);
    const end = starts[patch + 1] as number;
    let count = queued;
    for (let item = starts[patch] as number; item < end; item++) {
      const other = items[item] as number;
      if (seen[other] === pointIndex) continue;
      seen[other] = pointIndex;
      queue[count++] = other;
    }
    return count;
  }
}

/** Where a walk around one point is and how far it reaches. */
class SolidScriptMeshPushWalk {
  x = 0;
  y = 0;
  z = 0;
  reach = 0;
  reachSquared = 0;

  /**
   * How much a patch counts: 1 at the point, falling to 0 at the reach.
   *
   * @param centers Patch centers, three numbers per patch.
   * @param at Index of the patch's first number.
   * @returns Weight, or -1 when the patch center lies out of reach.
   */
  weightAt(centers: Float64Array, at: number): number {
    const dx = (centers[at] as number) - this.x;
    const dy = (centers[at + 1] as number) - this.y;
    const dz = (centers[at + 2] as number) - this.z;
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    return distanceSquared >= this.reachSquared ? -1 : 1 - Math.sqrt(distanceSquared) / this.reach;
  }

  /**
   * Starts a walk.
   *
   * @param x Point X.
   * @param y Point Y.
   * @param z Point Z.
   * @param reach Reach in metres.
   */
  set(x: number, y: number, z: number, reach: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.reach = reach;
    this.reachSquared = reach * reach;
  }
}

/**
 * Ways a mesh's points move when pushed: the surface's normal around each
 * point, out to a reach, with nearer parts counting more. A point by a sharp
 * edge leans towards the faces across it, more the closer it is, so pushed
 * points turn smoothly around the edge instead of crossing their neighbours.
 * Points with a long reach look at coarser patches of faces.
 */
export class SolidScriptMeshPushDirections {
  private readonly levels: SolidScriptMeshPushLevel[];
  private readonly finestPatchSize: number;
  private readonly sum = new THREE.Vector3();
  private readonly walk = new SolidScriptMeshPushWalk();

  /**
   * Reads the faces of a mesh.
   *
   * @param mesh Mesh.
   */
  constructor(private readonly mesh: SolidScriptShapeMesh) {
    const graph = SolidScriptMeshPatchGraph.fromFaces(mesh);
    this.levels = [new SolidScriptMeshPushLevel(graph, 0)];
    this.finestPatchSize = SolidScriptMeshPushDirections.faceSizeAverage(graph);
  }

  /**
   * Way one point moves.
   *
   * @param pointIndex Point number.
   * @param reach How far around the point to look at the surface, in metres.
   * @param normal The point's own normal, used when nothing around it decides.
   * @returns Unit direction.
   */
  direction(pointIndex: number, reach: number, normal: THREE.Vector3): THREE.Vector3 {
    if (!(reach > 0)) return normal;
    const level = this.levelFor(reach);
    const around = this.surroundingNormalSum(level, pointIndex, reach);
    if (around.lengthSq() === 0 || around.dot(normal) <= 0) return normal;
    return around.clone().normalize();
  }

  /**
   * Coarsest graph whose patches still fit enough times across a reach.
   *
   * @param reach Reach in metres.
   * @returns Level.
   */
  private levelFor(reach: number): SolidScriptMeshPushLevel {
    const fits = reach / (SOLID_SCRIPT_DISPLACE_PATCHES_PER_REACH * this.finestPatchSize);
    const wanted = fits >= 2 ? Math.floor(Math.log2(fits)) : 0;
    while (this.levels.length <= wanted && this.levelAdd()) continue;
    return this.levels[Math.min(wanted, this.levels.length - 1)] as SolidScriptMeshPushLevel;
  }

  /**
   * Adds the next coarser graph.
   *
   * @returns False when the last graph is already as coarse as it gets: one
   *   patch per way the surface faces.
   */
  private levelAdd(): boolean {
    const finer = this.levels[this.levels.length - 1] as SolidScriptMeshPushLevel;
    if (
      finer.graph.patchCount <= SOLID_SCRIPT_DISPLACE_COARSEST_PATCHES ||
      this.levels.length >= SOLID_SCRIPT_DISPLACE_LEVELS_MAX
    )
      return false;
    const size = this.finestPatchSize * 2 ** this.levels.length;
    this.levels.push(new SolidScriptMeshPushLevel(finer.graph.coarser(size), finer.spread + size * Math.sqrt(3)));
    return true;
  }

  /**
   * Sum of the area-weighted normals of the patches joined to a point whose
   * centers lie within a reach, each counting less the farther it is.
   *
   * @param level Graph to walk.
   * @param pointIndex Point number.
   * @param reach Reach in metres.
   * @returns Unnormalized sum, reused by the next call.
   */
  private surroundingNormalSum(level: SolidScriptMeshPushLevel, pointIndex: number, reach: number): THREE.Vector3 {
    const point = this.mesh.points[pointIndex] as THREE.Vector3;
    this.walk.set(point.x, point.y, point.z, reach);
    const { pointFaces, facePatch } = level.graph;
    let queued = 0;
    for (let item = pointFaces.starts[pointIndex] ?? 0; item < (pointFaces.starts[pointIndex + 1] ?? 0); item++)
      queued = level.queueOne(facePatch[pointFaces.items[item] ?? 0] ?? 0, pointIndex, queued);
    return this.walkSum(level, queued, pointIndex);
  }

  /**
   * Visits the queued patches in turn, adding each one within reach to the sum
   * and queueing the patches next to it, until none is left.
   *
   * @param level Graph being walked.
   * @param queuedStart Patches queued so far.
   * @param pointIndex Point being looked around.
   * @returns Unnormalized sum, reused by the next call.
   */
  private walkSum(level: SolidScriptMeshPushLevel, queuedStart: number, pointIndex: number): THREE.Vector3 {
    const { areas, centers } = level.graph;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let queued = queuedStart;
    for (let next = 0; next < queued; next++) {
      const patch = level.queue[next] as number;
      const weight = this.walk.weightAt(centers, patch * 3);
      if (weight < 0) continue;
      sumX += (areas[patch * 3] as number) * weight;
      sumY += (areas[patch * 3 + 1] as number) * weight;
      sumZ += (areas[patch * 3 + 2] as number) * weight;
      queued = level.queueAround(patch, pointIndex, queued);
    }
    return this.sum.set(sumX, sumY, sumZ);
  }

  /**
   * Typical edge length of a graph's patches, from their average area.
   *
   * @param graph Graph.
   * @returns Length in metres.
   */
  private static faceSizeAverage(graph: SolidScriptMeshPatchGraph): number {
    let total = 0;
    for (let patch = 0; patch < graph.patchCount; patch++)
      total += Math.hypot(
        graph.areas[patch * 3] ?? 0,
        graph.areas[patch * 3 + 1] ?? 0,
        graph.areas[patch * 3 + 2] ?? 0,
      );
    return Math.sqrt(total / 2 / Math.max(1, graph.patchCount));
  }
}

/**
 * Moves every point by a distance along the surface's normal. Points by sharp
 * edges move in a direction that turns smoothly around the edge, over a stretch
 * that grows with the distance, so the moved surface does not fold into
 * itself.
 *
 * @param mesh Mesh.
 * @param distance Distance per point, from the point, its normal and number.
 * @returns Displaced mesh.
 */
export function solidScriptMeshDisplace(
  mesh: SolidScriptShapeMesh,
  distance: (point: THREE.Vector3, normal: THREE.Vector3, index: number) => number,
): SolidScriptShapeMesh {
  const normals = solidScriptMeshPointNormals(mesh);
  const distances = mesh.points.map((point, index) =>
    solidScriptMeshDisplaceFinite(distance(point, normals[index] as THREE.Vector3, index)),
  );
  const directions = new SolidScriptMeshPushDirections(mesh);
  return {
    ...mesh,
    points: mesh.points.map((point, index) => {
      const moved = distances[index] as number;
      const reach = Math.abs(moved) * SOLID_SCRIPT_DISPLACE_REACH_PER_DISTANCE;
      return point.clone().addScaledVector(directions.direction(index, reach, normals[index] as THREE.Vector3), moved);
    }),
  };
}

/**
 * Keeps a distance a point may move by, or none when it is not a finite number.
 *
 * @param moved Distance in metres.
 * @returns The distance, or 0.
 */
function solidScriptMeshDisplaceFinite(moved: number): number {
  return Number.isFinite(moved) ? moved : 0;
}
