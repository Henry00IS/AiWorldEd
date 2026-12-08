import * as THREE from 'three';
import { getOrBuildFacePickBvh } from '@/selection/pick/mesh_pick_acceleration.js';
import type { TriangleBvh } from '@/selection/pick/triangle_bvh.js';

/** Max meshes triangle-tested per ray after sphere culling. */
export const AUDIO_SPACE_RAY_CANDIDATES_PER_RAY_MAXIMUM = 48;

/** Relative slack so float rounding never lets a sphere bound skip a real hit. */
const SPHERE_BOUND_SLACK = 1e-6;

/** Nearest solid hit of one acoustic ray. */
export interface AudioSpaceRayHit {
  /** World distance from the ray origin to the hit. */
  distance: number;
  /** Unit world-space normal of the hit triangle (either facing). */
  normal: THREE.Vector3;
}

/**
 * Creates an empty reusable ray hit record.
 *
 * @returns Hit with zero distance and an up normal.
 */
export function createAudioSpaceRayHit(): AudioSpaceRayHit {
  return { distance: 0, normal: new THREE.Vector3(0, 1, 0) };
}

/**
 * World meshes prepared for acoustic rays. World bounding spheres and inverse
 * matrices are computed once per prepare and shared by every ray until the next
 * prepare; triangle tests use each mesh's cached face-pick triangle tree (no
 * physics world needed), nearest sphere first, and stop once no remaining
 * sphere can hold a closer hit, so the nearest distance matches a full test of
 * every candidate.
 */
export class AudioSpaceRayScene {
  private readonly preparedMeshes: THREE.Mesh[] = [];
  private readonly preparedCenters: number[] = [];
  private readonly preparedRadii: number[] = [];
  private readonly preparedInverseMatrices: THREE.Matrix4[] = [];
  private readonly preparedTrees: (TriangleBvh | null | undefined)[] = [];
  private readonly candidateIndices: number[] = [];
  private readonly candidateDistances: number[] = [];
  private readonly candidateLowerBounds: number[] = [];
  private readonly fallbackHits: THREE.Intersection[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly ray = new THREE.Ray();
  private readonly sphere = new THREE.Sphere();
  private readonly localOrigin = new THREE.Vector3();
  private readonly localTip = new THREE.Vector3();
  private readonly localNormal = new THREE.Vector3();
  private readonly normalMatrix = new THREE.Matrix3();

  /**
   * Caches the world bounding sphere and inverse world matrix of every visible
   * mesh with geometry.
   *
   * @param meshes Solid candidates.
   */
  prepare(meshes: readonly THREE.Mesh[]): void {
    this.preparedMeshes.length = 0;
    this.preparedCenters.length = 0;
    this.preparedRadii.length = 0;
    this.preparedTrees.length = 0;
    for (let index = 0; index < meshes.length; index++) {
      const mesh = meshes[index];
      if (mesh && mesh.visible && mesh.geometry && writeMeshWorldBoundingSphere(mesh, this.sphere)) {
        this.preparedAppend(mesh);
      }
    }
  }

  /**
   * Returns how many meshes the latest prepare kept.
   *
   * @returns Prepared mesh count.
   */
  getPreparedMeshCount(): number {
    return this.preparedMeshes.length;
  }

  /**
   * Returns one prepared mesh.
   *
   * @param index Prepared mesh index.
   * @returns Mesh, or null when out of range.
   */
  getPreparedMesh(index: number): THREE.Mesh | null {
    return this.preparedMeshes[index] ?? null;
  }

  /**
   * Copies one prepared world bounding sphere.
   *
   * @param index Prepared mesh index.
   * @param target Receives the sphere.
   * @returns The target.
   */
  readPreparedSphere(index: number, target: THREE.Sphere): THREE.Sphere {
    this.loadPreparedSphere(index);
    return target.copy(this.sphere);
  }

  /**
   * Finds the nearest solid hit of a ray against the prepared meshes.
   *
   * @param origin World ray origin.
   * @param direction Unit world ray direction.
   * @param maxDistance Ray length.
   * @param hit Receives distance and world normal on a hit.
   * @returns True when the ray hit solid geometry within the length.
   */
  traceNearest(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number, hit: AudioSpaceRayHit): boolean {
    this.ray.origin.copy(origin);
    this.ray.direction.copy(direction);
    this.collectCandidates(maxDistance);
    if (this.candidateIndices.length === 0) {
      return false;
    }
    this.sortCandidatesByLowerBound();
    return this.traceCandidatesNearestFirst(maxDistance, hit);
  }

  /**
   * Appends one mesh whose world sphere is in the scratch sphere.
   *
   * @param mesh Prepared mesh.
   */
  private preparedAppend(mesh: THREE.Mesh): void {
    const slot = this.preparedMeshes.length;
    this.preparedMeshes.push(mesh);
    this.preparedCenters.push(this.sphere.center.x, this.sphere.center.y, this.sphere.center.z);
    this.preparedRadii.push(this.sphere.radius);
    this.preparedTrees.push(undefined);
    const inverse = this.preparedInverseMatrices[slot] ?? new THREE.Matrix4();
    this.preparedInverseMatrices[slot] = inverse.copy(mesh.matrixWorld).invert();
  }

  /**
   * Collects meshes whose world spheres may hit the ray, capped to the nearest
   * candidates by distance along the ray.
   *
   * @param maxDistance Ray length.
   */
  private collectCandidates(maxDistance: number): void {
    this.candidateIndices.length = 0;
    this.candidateDistances.length = 0;
    this.candidateLowerBounds.length = 0;
    for (let index = 0; index < this.preparedMeshes.length; index++) {
      this.loadPreparedSphere(index);
      if (!this.ray.intersectsSphere(this.sphere)) {
        continue;
      }
      const alongRay = signedDistanceAlongRay(this.ray, this.sphere.center);
      if (alongRay - this.sphere.radius > maxDistance || alongRay < -this.sphere.radius) {
        continue;
      }
      this.insertCandidate(index, Math.max(0, alongRay), this.lowerBoundOf(index, alongRay));
    }
  }

  /**
   * Copies one prepared world sphere into the scratch sphere.
   *
   * @param index Prepared mesh index.
   */
  private loadPreparedSphere(index: number): void {
    const offset = index * 3;
    this.sphere.center.set(
      this.preparedCenters[offset] ?? 0,
      this.preparedCenters[offset + 1] ?? 0,
      this.preparedCenters[offset + 2] ?? 0,
    );
    this.sphere.radius = this.preparedRadii[index] ?? 0;
  }

  /**
   * Returns the smallest hit distance a mesh could produce along the ray.
   * Meshes whose triangles may leave their geometry sphere get no bound.
   *
   * @param index Prepared mesh index.
   * @param alongRay Distance along the ray to the sphere center.
   * @returns Lower bound for any hit on that mesh.
   */
  private lowerBoundOf(index: number, alongRay: number): number {
    const mesh = this.preparedMeshes[index];
    if (!mesh || isMeshBoundBySphereUnreliable(mesh)) {
      return 0;
    }
    const radius = this.sphere.radius;
    return alongRay - radius - SPHERE_BOUND_SLACK * (1 + radius + Math.abs(alongRay));
  }

  /**
   * Inserts a candidate into the capped list, replacing the farthest one when
   * full.
   *
   * @param index Prepared mesh index.
   * @param approximateDistance Distance proxy along the ray.
   * @param lowerBound Smallest possible hit distance on that mesh.
   */
  private insertCandidate(index: number, approximateDistance: number, lowerBound: number): void {
    if (this.candidateIndices.length < AUDIO_SPACE_RAY_CANDIDATES_PER_RAY_MAXIMUM) {
      this.candidateIndices.push(index);
      this.candidateDistances.push(approximateDistance);
      this.candidateLowerBounds.push(lowerBound);
      return;
    }
    const worstSlot = this.farthestCandidateSlot();
    if (approximateDistance >= (this.candidateDistances[worstSlot] ?? 0)) {
      return;
    }
    this.candidateIndices[worstSlot] = index;
    this.candidateDistances[worstSlot] = approximateDistance;
    this.candidateLowerBounds[worstSlot] = lowerBound;
  }

  /**
   * Finds the first slot holding the largest approximate distance.
   *
   * @returns Slot index into the candidate arrays.
   */
  private farthestCandidateSlot(): number {
    let worstSlot = 0;
    let worstDistance = this.candidateDistances[0] ?? 0;
    for (let slot = 1; slot < this.candidateDistances.length; slot++) {
      const distance = this.candidateDistances[slot] ?? 0;
      if (distance > worstDistance) {
        worstDistance = distance;
        worstSlot = slot;
      }
    }
    return worstSlot;
  }

  /** Insertion-sorts the candidates by ascending hit lower bound. */
  private sortCandidatesByLowerBound(): void {
    const indices = this.candidateIndices;
    const bounds = this.candidateLowerBounds;
    for (let slot = 1; slot < indices.length; slot++) {
      const index = indices[slot] ?? 0;
      const bound = bounds[slot] ?? 0;
      let target = slot - 1;
      while (target >= 0 && (bounds[target] ?? 0) > bound) {
        indices[target + 1] = indices[target] ?? 0;
        bounds[target + 1] = bounds[target] ?? 0;
        target--;
      }
      indices[target + 1] = index;
      bounds[target + 1] = bound;
    }
  }

  /**
   * Triangle-tests candidates nearest bound first until no remaining one can
   * beat the closest hit.
   *
   * @param maxDistance Ray length.
   * @param hit Receives the nearest hit.
   * @returns True when any candidate was hit within the length.
   */
  private traceCandidatesNearestFirst(maxDistance: number, hit: AudioSpaceRayHit): boolean {
    hit.distance = maxDistance;
    let found = false;
    for (let slot = 0; slot < this.candidateIndices.length; slot++) {
      if ((this.candidateLowerBounds[slot] ?? 0) > hit.distance) {
        break;
      }
      const index = this.candidateIndices[slot] ?? -1;
      const mesh = this.preparedMeshes[index];
      if (mesh && mesh.layers.test(this.raycaster.layers) && this.traceMesh(index, mesh, hit)) {
        found = true;
      }
    }
    return found;
  }

  /**
   * Tests one mesh and stores a closer hit in the record.
   *
   * @param index Prepared mesh index.
   * @param mesh Mesh to test.
   * @param hit Hit record holding the closest distance so far.
   * @returns True when this mesh produced a closer hit.
   */
  private traceMesh(index: number, mesh: THREE.Mesh, hit: AudioSpaceRayHit): boolean {
    const tree = this.treeFor(index, mesh);
    if (tree) {
      return this.traceTree(index, tree, hit);
    }
    return this.traceFallback(mesh, hit);
  }

  /**
   * Returns the cached face-pick tree of a prepared mesh, building it on first
   * use; skinned and instanced meshes get none.
   *
   * @param index Prepared mesh index.
   * @param mesh Prepared mesh.
   * @returns Triangle tree, or null when the mesh needs the fallback.
   */
  private treeFor(index: number, mesh: THREE.Mesh): TriangleBvh | null {
    const cached = this.preparedTrees[index];
    if (cached !== undefined) {
      return cached;
    }
    const tree = isMeshBoundBySphereUnreliable(mesh) ? null : getOrBuildFacePickBvh(mesh);
    this.preparedTrees[index] = tree;
    return tree;
  }

  /**
   * Traces the ray in mesh-local space through the triangle tree. The local
   * direction is not renormalized so the local ray parameter equals the world
   * distance.
   *
   * @param index Prepared mesh index.
   * @param tree Mesh triangle tree.
   * @param hit Hit record holding the closest distance so far.
   * @returns True when the tree produced a closer hit.
   */
  private traceTree(index: number, tree: TriangleBvh, hit: AudioSpaceRayHit): boolean {
    const inverse = this.preparedInverseMatrices[index];
    if (!inverse) {
      return false;
    }
    this.localOrigin.copy(this.ray.origin).applyMatrix4(inverse);
    this.localTip.copy(this.ray.origin).add(this.ray.direction).applyMatrix4(inverse).sub(this.localOrigin);
    const distance = tree.raycastNearestDistance(this.localOrigin, this.localTip, hit.distance);
    if (distance < 0) {
      return false;
    }
    hit.distance = distance;
    tree.readClosestHitLocalNormal(this.localNormal);
    writeWorldNormalFromInverse(this.localNormal, inverse, hit.normal);
    return true;
  }

  /**
   * Traces skinned or instanced meshes with the stock mesh raycast.
   *
   * @param mesh Mesh to test.
   * @param hit Hit record holding the closest distance so far.
   * @returns True when the mesh produced a closer hit.
   */
  private traceFallback(mesh: THREE.Mesh, hit: AudioSpaceRayHit): boolean {
    this.raycaster.ray.copy(this.ray);
    this.raycaster.far = hit.distance;
    this.fallbackHits.length = 0;
    mesh.raycast(this.raycaster, this.fallbackHits);
    const closest = nearestIntersection(this.fallbackHits);
    this.fallbackHits.length = 0;
    if (!closest || closest.distance >= hit.distance) {
      return false;
    }
    hit.distance = closest.distance;
    this.normalMatrix.getNormalMatrix(mesh.matrixWorld);
    hit.normal
      .copy(closest.face?.normal ?? this.ray.direction)
      .applyMatrix3(this.normalMatrix)
      .normalize();
    return true;
  }
}

/**
 * Returns the intersection with the smallest distance.
 *
 * @param hits Mesh raycast hits.
 * @returns Closest hit, or null when empty.
 */
function nearestIntersection(hits: readonly THREE.Intersection[]): THREE.Intersection | null {
  let closest: THREE.Intersection | null = null;
  for (let index = 0; index < hits.length; index++) {
    const candidate = hits[index];
    if (candidate && (!closest || candidate.distance < closest.distance)) {
      closest = candidate;
    }
  }
  return closest;
}

/**
 * Transforms a local normal to world space with the transpose of an inverse
 * world matrix and normalizes it.
 *
 * @param localNormal Unit local normal.
 * @param inverse Inverse world matrix of the mesh.
 * @param target Receives the unit world normal.
 */
function writeWorldNormalFromInverse(localNormal: THREE.Vector3, inverse: THREE.Matrix4, target: THREE.Vector3): void {
  const elements = inverse.elements;
  const x = localNormal.x;
  const y = localNormal.y;
  const z = localNormal.z;
  target.set(
    (elements[0] ?? 0) * x + (elements[1] ?? 0) * y + (elements[2] ?? 0) * z,
    (elements[4] ?? 0) * x + (elements[5] ?? 0) * y + (elements[6] ?? 0) * z,
    (elements[8] ?? 0) * x + (elements[9] ?? 0) * y + (elements[10] ?? 0) * z,
  );
  if (target.lengthSq() < 1e-20) {
    target.set(0, 1, 0);
    return;
  }
  target.normalize();
}

/**
 * Writes a mesh's world bounding sphere.
 *
 * @param mesh Mesh with geometry.
 * @param target Destination sphere.
 * @returns False when the sphere cannot be built or is empty.
 */
function writeMeshWorldBoundingSphere(mesh: THREE.Mesh, target: THREE.Sphere): boolean {
  const geometry = mesh.geometry;
  if (!geometry.boundingSphere) {
    geometry.computeBoundingSphere();
  }
  const localSphere = geometry.boundingSphere;
  if (!localSphere || !Number.isFinite(localSphere.radius)) {
    return false;
  }
  mesh.updateWorldMatrix(true, false);
  target.center.copy(localSphere.center).applyMatrix4(mesh.matrixWorld);
  target.radius = localSphere.radius * mesh.matrixWorld.getMaxScaleOnAxis();
  return target.radius > 0 && Number.isFinite(target.radius);
}

/**
 * Tells whether a mesh's hits may fall outside its geometry bounding sphere
 * (skinned or instanced meshes), so no distance bound or triangle tree
 * applies.
 *
 * @param mesh Mesh to check.
 * @returns True when the sphere bound must not be trusted.
 */
function isMeshBoundBySphereUnreliable(mesh: THREE.Mesh): boolean {
  return mesh instanceof THREE.SkinnedMesh || mesh instanceof THREE.InstancedMesh;
}

/**
 * Signed distance from the ray origin to a point, measured along the ray.
 *
 * @param ray Ray with unit direction.
 * @param point World point.
 * @returns Signed distance along the ray direction.
 */
function signedDistanceAlongRay(ray: THREE.Ray, point: THREE.Vector3): number {
  return (
    (point.x - ray.origin.x) * ray.direction.x +
    (point.y - ray.origin.y) * ray.direction.y +
    (point.z - ray.origin.z) * ray.direction.z
  );
}
