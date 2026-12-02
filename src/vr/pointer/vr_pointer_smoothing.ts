import * as THREE from 'three';

/** Frame rate the per-frame tuning below is written for. */
const VR_POINTER_SMOOTH_TUNED_HZ = 90;

/** Turn (radians per 90 Hz frame) at and above which the laser follows at once. */
const VR_POINTER_SMOOTH_FAST_RADIANS = 0.035;

/** Share of the way the laser moves per frame when the hand is nearly still. */
const VR_POINTER_SMOOTH_SLOW_BLEND = 0.2;

/**
 * Hand travel (meters per 90 Hz frame) at and above which the origin follows at
 * once.
 */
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
 * Blend for a change over a frame of any length: the change is measured as a
 * speed against the 90 Hz tuning and the blend compounds over the frame, so the
 * laser feels the same at 72, 90 or 120 Hz.
 *
 * @param change Size of the change this frame.
 * @param fast Change per 90 Hz frame that passes at once.
 * @param deltaSeconds Frame time.
 * @returns Blend 0..1.
 */
export function vrPointerSmoothBlendTimed(change: number, fast: number, deltaSeconds: number): number {
  const frames = Math.max(1e-3, deltaSeconds * VR_POINTER_SMOOTH_TUNED_HZ);
  const blend = vrPointerSmoothBlend(change / frames, fast);
  return 1 - (1 - blend) ** frames;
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
   * Moves the steadied aim toward the raw aim.
   *
   * @param origin Raw aim origin.
   * @param direction Raw aim direction (unit).
   * @param deltaSeconds Frame time.
   */
  update(origin: THREE.Vector3, direction: THREE.Vector3, deltaSeconds = 1 / VR_POINTER_SMOOTH_TUNED_HZ): void {
    if (!this.hasValue) return this.snap(origin, direction);
    const turn = this.direction.angleTo(direction);
    this.direction.lerp(direction, vrPointerSmoothBlendTimed(turn, VR_POINTER_SMOOTH_FAST_RADIANS, deltaSeconds));
    this.direction.normalize();
    const travel = this.origin.distanceTo(origin);
    this.origin.lerp(origin, vrPointerSmoothBlendTimed(travel, VR_POINTER_SMOOTH_FAST_METERS, deltaSeconds));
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

  /**
   * Tells whether the laser has an aim yet (after a reset it has none).
   *
   * @returns True once updated.
   */
  hasAim(): boolean {
    return this.hasValue;
  }

  /** Forgets the aim (the next one is taken as is). */
  reset(): void {
    this.hasValue = false;
  }
}
