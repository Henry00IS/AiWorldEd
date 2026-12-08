import * as THREE from 'three';
import type { AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';

/**
 * Objects smaller than this radius do not invalidate room estimates when they
 * move (world units).
 */
export const AUDIO_SPACE_CHANGE_MIN_RADIUS = 1;

/** Movement or growth below this does not count as a change (world units). */
const CHANGE_EPSILON = 1e-3;

/** Last known placement of one prepared mesh. */
interface AudioSpaceTrackedMesh {
  /** World sphere at the last refresh. */
  sphere: THREE.Sphere;
  /** Geometry at the last refresh. */
  geometry: THREE.BufferGeometry;
  /** Refresh pass that last saw the mesh. */
  seenPass: number;
}

/**
 * Compares each scene refresh with the previous one and reports the world
 * spheres of objects that were added, removed, moved, resized, or rebuilt, so
 * only room estimates near a change go stale. Small objects such as balls or
 * props are ignored; age-based refresh picks them up.
 */
export class AudioSpaceSceneChangeTracker {
  private readonly tracked = new Map<THREE.Mesh, AudioSpaceTrackedMesh>();
  private readonly changed: THREE.Sphere[] = [];
  private readonly sphere = new THREE.Sphere();
  private changedCount = 0;
  private pass = 0;

  /** Forgets every tracked mesh, so the next refresh counts as a fresh world. */
  clear(): void {
    this.tracked.clear();
    this.pass = 0;
  }

  /**
   * Diffs the freshly prepared scene against the last one.
   *
   * @param scene Freshly prepared ray scene.
   * @returns Changed world spheres (reused, valid until the next update); none
   *   on the first refresh.
   */
  update(scene: AudioSpaceRayScene): readonly THREE.Sphere[] {
    this.changedCount = 0;
    const firstPass = this.pass === 0;
    this.pass++;
    for (let index = 0; index < scene.getPreparedMeshCount(); index++) {
      this.updateMesh(scene, index, firstPass);
    }
    this.collectRemoved();
    return this.changed.slice(0, this.changedCount);
  }

  /**
   * Updates one prepared mesh and reports it when it changed.
   *
   * @param scene Prepared scene.
   * @param index Prepared mesh index.
   * @param firstPass True on the first refresh, which reports nothing.
   */
  private updateMesh(scene: AudioSpaceRayScene, index: number, firstPass: boolean): void {
    const mesh = scene.getPreparedMesh(index);
    if (!mesh) {
      return;
    }
    scene.readPreparedSphere(index, this.sphere);
    const known = this.tracked.get(mesh);
    if (!known) {
      this.tracked.set(mesh, { sphere: this.sphere.clone(), geometry: mesh.geometry, seenPass: this.pass });
      if (!firstPass) this.report(this.sphere);
      return;
    }
    known.seenPass = this.pass;
    if (known.geometry === mesh.geometry && isSameSphere(known.sphere, this.sphere)) {
      return;
    }
    this.report(known.sphere);
    this.report(this.sphere);
    known.sphere.copy(this.sphere);
    known.geometry = mesh.geometry;
  }

  /** Reports and forgets meshes the latest refresh no longer had. */
  private collectRemoved(): void {
    for (const [mesh, known] of this.tracked) {
      if (known.seenPass !== this.pass) {
        this.report(known.sphere);
        this.tracked.delete(mesh);
      }
    }
  }

  /**
   * Adds a changed sphere unless the object is too small to matter.
   *
   * @param sphere Changed world sphere.
   */
  private report(sphere: THREE.Sphere): void {
    if (!(sphere.radius >= AUDIO_SPACE_CHANGE_MIN_RADIUS)) {
      return;
    }
    const slot = this.changed[this.changedCount] ?? new THREE.Sphere();
    this.changed[this.changedCount++] = slot.copy(sphere);
  }
}

/**
 * Tells whether two spheres match within the change epsilon.
 *
 * @param a First sphere.
 * @param b Second sphere.
 * @returns True when centers and radii match.
 */
function isSameSphere(a: THREE.Sphere, b: THREE.Sphere): boolean {
  return (
    a.center.distanceToSquared(b.center) <= CHANGE_EPSILON * CHANGE_EPSILON &&
    Math.abs(a.radius - b.radius) <= CHANGE_EPSILON
  );
}
