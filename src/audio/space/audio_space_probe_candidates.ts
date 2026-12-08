import * as THREE from 'three';

/** Max meshes triangle-tested per ray after sphere culling. */
export const AUDIO_SPACE_PROBE_CANDIDATES_PER_RAY_MAXIMUM = 48;

/** Relative slack so float rounding never lets a sphere bound skip a real hit. */
const SPHERE_BOUND_SLACK = 1e-6;

/**
 * Reusable world-sphere cache and nearest-hit ray search for the audio room
 * probe. World spheres and ignore checks are computed once per sample and
 * shared by all rays; triangle tests run nearest sphere first and stop once no
 * remaining sphere can hold a closer hit, so the nearest distance matches a
 * full test of every candidate.
 */
export class AudioSpaceProbeCandidates {
  private readonly preparedMeshes: THREE.Mesh[] = [];
  private readonly preparedCenters: number[] = [];
  private readonly preparedRadii: number[] = [];
  private readonly candidateIndices: number[] = [];
  private readonly candidateDistances: number[] = [];
  private readonly candidateLowerBounds: number[] = [];
  private readonly hits: THREE.Intersection[] = [];
  private readonly sphere = new THREE.Sphere();

  /**
   * Caches the world bounding sphere of every visible, not-ignored mesh.
   *
   * @param meshes Solid candidates.
   * @param ignored Roots whose meshes are skipped.
   */
  prepare(meshes: readonly THREE.Mesh[], ignored: readonly THREE.Object3D[]): void {
    this.preparedMeshes.length = 0;
    this.preparedCenters.length = 0;
    this.preparedRadii.length = 0;
    for (let index = 0; index < meshes.length; index++) {
      const mesh = meshes[index];
      if (!mesh || !mesh.visible || !mesh.geometry || isMeshUnderIgnoredRoot(mesh, ignored)) {
        continue;
      }
      if (writeMeshWorldBoundingSphere(mesh, this.sphere)) {
        this.preparedMeshes.push(mesh);
        this.preparedCenters.push(this.sphere.center.x, this.sphere.center.y, this.sphere.center.z);
        this.preparedRadii.push(this.sphere.radius);
      }
    }
  }

  /**
   * Returns the nearest hit distance of the raycaster's ray against the
   * prepared meshes.
   *
   * @param raycaster Raycaster holding the ray and far limit.
   * @returns Nearest hit distance, or null on void.
   */
  nearestHitDistance(raycaster: THREE.Raycaster): number | null {
    this.collectCandidates(raycaster.ray, raycaster.far);
    if (this.candidateIndices.length === 0) {
      return null;
    }
    this.sortCandidatesByLowerBound();
    return this.raycastCandidatesNearestFirst(raycaster);
  }

  /**
   * Collects meshes whose world spheres may hit the ray, capped to the nearest
   * candidates by distance along the ray.
   *
   * @param ray Active ray.
   * @param maxDistance Ray length.
   */
  private collectCandidates(ray: THREE.Ray, maxDistance: number): void {
    this.candidateIndices.length = 0;
    this.candidateDistances.length = 0;
    this.candidateLowerBounds.length = 0;
    for (let index = 0; index < this.preparedMeshes.length; index++) {
      this.loadPreparedSphere(index);
      if (!ray.intersectsSphere(this.sphere)) {
        continue;
      }
      const alongRay = signedDistanceAlongRay(ray, this.sphere.center);
      if (alongRay > maxDistance || alongRay < -this.sphere.radius) {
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
      return -Infinity;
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
    if (this.candidateIndices.length < AUDIO_SPACE_PROBE_CANDIDATES_PER_RAY_MAXIMUM) {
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
   * @param raycaster Raycaster holding the ray and layer mask.
   * @returns Nearest hit distance, or null on void.
   */
  private raycastCandidatesNearestFirst(raycaster: THREE.Raycaster): number | null {
    let nearest = Infinity;
    for (let slot = 0; slot < this.candidateIndices.length; slot++) {
      if ((this.candidateLowerBounds[slot] ?? -Infinity) > nearest) {
        break;
      }
      const mesh = this.preparedMeshes[this.candidateIndices[slot] ?? -1];
      if (mesh && mesh.layers.test(raycaster.layers)) {
        nearest = this.nearestMeshHitDistance(mesh, raycaster, nearest);
      }
    }
    return nearest === Infinity ? null : nearest;
  }

  /**
   * Raycasts one mesh and folds its hits into the running nearest distance.
   *
   * @param mesh Mesh to test.
   * @param raycaster Active raycaster.
   * @param nearest Closest distance found so far.
   * @returns Updated closest distance.
   */
  private nearestMeshHitDistance(mesh: THREE.Mesh, raycaster: THREE.Raycaster, nearest: number): number {
    this.hits.length = 0;
    mesh.raycast(raycaster, this.hits);
    let closest = nearest;
    for (let index = 0; index < this.hits.length; index++) {
      const distance = this.hits[index]?.distance ?? Infinity;
      if (distance < closest) {
        closest = distance;
      }
    }
    this.hits.length = 0;
    return closest;
  }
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
  if (!localSphere) {
    return false;
  }
  mesh.updateWorldMatrix(true, false);
  target.center.copy(localSphere.center).applyMatrix4(mesh.matrixWorld);
  target.radius = localSphere.radius * mesh.matrixWorld.getMaxScaleOnAxis();
  return target.radius > 0;
}

/**
 * Tells whether a mesh's hits may fall outside its geometry bounding sphere
 * (skinned or instanced meshes), so no distance bound applies.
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

/**
 * Tells whether a mesh is one of the ignored roots or nested under one.
 *
 * @param mesh Candidate mesh.
 * @param ignored Roots to exclude.
 * @returns True when the mesh should be skipped.
 */
function isMeshUnderIgnoredRoot(mesh: THREE.Object3D, ignored: readonly THREE.Object3D[]): boolean {
  if (ignored.length === 0) {
    return false;
  }
  for (let current: THREE.Object3D | null = mesh; current; current = current.parent) {
    if (ignored.includes(current)) {
      return true;
    }
  }
  return false;
}
