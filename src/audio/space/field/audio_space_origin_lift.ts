import * as THREE from 'three';
import { createAudioSpaceRayHit, type AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';

/** Probe points sit at least this high above a floor (world units). */
const LIFT_HEIGHT = 1;

/** Gap kept below a ceiling when lifting (world units). */
const CEILING_GAP = 0.1;

/**
 * Height above a point at which lift rays start, so a point resting on a floor
 * does not hit it at zero (world units).
 */
const SURFACE_OFFSET = 0.05;

/** Gap kept before a surface between a sound and its cell point (world units). */
const CELL_POINT_SURFACE_GAP = 0.25;

/** Up and down directions. */
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Places probe points: lifts a point resting on a floor to ear height, and
 * moves a sound's probe to the fixed point of its cell so every client probes
 * the same spot, unless a surface lies in between.
 */
export class AudioSpaceOriginLift {
  private readonly hit = createAudioSpaceRayHit();
  private readonly start = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();

  /**
   * Raises a point that sits on a floor so its probe hears the room rather than
   * the floor, staying below any ceiling.
   *
   * @param scene Prepared ray scene.
   * @param position Point to lift.
   * @param target Receives the lifted point.
   * @returns The target.
   */
  lift(scene: AudioSpaceRayScene, position: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    this.start.copy(position);
    this.start.y += SURFACE_OFFSET;
    if (!scene.traceNearest(this.start, DOWN, LIFT_HEIGHT, this.hit)) {
      return target.copy(position);
    }
    let lift = LIFT_HEIGHT - this.hit.distance;
    if (scene.traceNearest(this.start, UP, lift + CEILING_GAP, this.hit)) {
      lift = Math.max(0, this.hit.distance - CEILING_GAP);
    }
    return target.copy(this.start).setY(this.start.y + lift);
  }

  /**
   * Resolves the probe point of a sound's cell: the lifted cell point when the
   * lifted sound can reach it, otherwise as far toward it as the first surface
   * allows.
   *
   * @param scene Prepared ray scene.
   * @param sound Sound position.
   * @param cellPoint Fixed point of the sound's cell.
   * @param target Receives the probe point.
   * @returns The target.
   */
  resolveCellOrigin(
    scene: AudioSpaceRayScene,
    sound: THREE.Vector3,
    cellPoint: THREE.Vector3,
    target: THREE.Vector3,
  ): THREE.Vector3 {
    const from = this.lift(scene, sound, new THREE.Vector3());
    this.lift(scene, cellPoint, target);
    this.direction.subVectors(target, from);
    const length = this.direction.length();
    if (length <= 1e-6 || !scene.traceNearest(from, this.direction.divideScalar(length), length, this.hit)) {
      return target;
    }
    return target.copy(from).addScaledVector(this.direction, Math.max(0, this.hit.distance - CELL_POINT_SURFACE_GAP));
  }
}
