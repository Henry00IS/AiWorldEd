import * as THREE from 'three';

/** Turn (radians per frame) at and above which the laser follows at once. */
const VR_POINTER_SMOOTH_FAST_RADIANS = 0.035;

/** Share of the way the laser moves per frame when the hand is nearly still. */
const VR_POINTER_SMOOTH_SLOW_BLEND = 0.2;

/** Hand travel (meters per frame) at and above which the origin follows at once. */
const VR_POINTER_SMOOTH_FAST_METERS = 0.02;

/**
 * Blend for a change: small changes (hand tremor) are filtered hard, fast ones
 * pass straight through so the laser never lags a deliberate move.
 *
 * @param change Size of the change.
 * @param fast Change that passes at once.
 * @returns Blend 0..1.
 */
export function vrPointerSmoothBlend(change: number, fast: number): number {
  const t = Math.min(1, change / fast);
  return VR_POINTER_SMOOTH_SLOW_BLEND + (1 - VR_POINTER_SMOOTH_SLOW_BLEND) * t * t;
}

/**
 * Steadies the laser of a hand: an adaptive low-pass on the aim origin and
 * direction that removes tremor but not intent.
 */
export class VrPointerSmoothing {
  readonly origin = new THREE.Vector3();
  readonly direction = new THREE.Vector3(0, 0, -1);
  private hasValue = false;

  /**
   * Takes this frame's raw aim.
   *
   * @param origin Raw origin.
   * @param direction Raw unit direction.
   */
  update(origin: THREE.Vector3, direction: THREE.Vector3): void {
    if (!this.hasValue) return this.snap(origin, direction);
    const turn = this.direction.angleTo(direction);
    this.direction.lerp(direction, vrPointerSmoothBlend(turn, VR_POINTER_SMOOTH_FAST_RADIANS)).normalize();
    const travel = this.origin.distanceTo(origin);
    this.origin.lerp(origin, vrPointerSmoothBlend(travel, VR_POINTER_SMOOTH_FAST_METERS));
  }

  /**
   * Jumps to an aim without smoothing.
   *
   * @param origin Origin.
   * @param direction Unit direction.
   */
  snap(origin: THREE.Vector3, direction: THREE.Vector3): void {
    this.origin.copy(origin);
    this.direction.copy(direction);
    this.hasValue = true;
  }

  /** Forgets the aim (the next one is taken as is). */
  reset(): void {
    this.hasValue = false;
  }
}
