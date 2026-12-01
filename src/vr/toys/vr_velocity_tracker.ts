import * as THREE from 'three';

/** Samples kept (enough for ~100 ms at 120 Hz). */
const VR_VELOCITY_TRACKER_SAMPLES = 12;

/** How far back the release velocity looks (seconds). */
export const VR_VELOCITY_TRACKER_WINDOW_SECONDS = 0.08;

/**
 * Tracks a hand's recent world positions and estimates its velocity the way a
 * throw feels: the least-squares slope over the last few frames, so a single
 * jittery frame at the release does not spoil the throw.
 */
export class VrVelocityTracker {
  private readonly samples = new Float64Array(VR_VELOCITY_TRACKER_SAMPLES * 4);
  private count = 0;
  private head = 0;

  /**
   * Records a position.
   *
   * @param position World position.
   * @param seconds Time.
   */
  push(position: THREE.Vector3, seconds: number): void {
    const offset = this.head * 4;
    this.samples[offset] = position.x;
    this.samples[offset + 1] = position.y;
    this.samples[offset + 2] = position.z;
    this.samples[offset + 3] = seconds;
    this.head = (this.head + 1) % VR_VELOCITY_TRACKER_SAMPLES;
    this.count = Math.min(this.count + 1, VR_VELOCITY_TRACKER_SAMPLES);
  }

  /** Forgets every sample. */
  reset(): void {
    this.count = 0;
    this.head = 0;
  }

  /**
   * Estimates the velocity over the recent window.
   *
   * @param target Destination (zero with too few samples).
   * @returns The target.
   */
  velocity(target: THREE.Vector3): THREE.Vector3 {
    target.set(0, 0, 0);
    const newest = this.sampleTime(0);
    let n = 0;
    let meanT = 0;
    for (; n < this.count && newest - this.sampleTime(n) <= VR_VELOCITY_TRACKER_WINDOW_SECONDS; n++)
      meanT += this.sampleTime(n);
    if (n < 2) return target;
    meanT /= n;
    return this.slope(n, meanT, target);
  }

  /**
   * Least-squares slope of the newest samples.
   *
   * @param n Sample count.
   * @param meanT Mean time.
   * @param target Destination.
   * @returns The target.
   */
  private slope(n: number, meanT: number, target: THREE.Vector3): THREE.Vector3 {
    let denominator = 0;
    let mx = 0;
    let my = 0;
    let mz = 0;
    for (let age = 0; age < n; age++) {
      const offset = this.sampleOffset(age);
      const dt = (this.samples[offset + 3] ?? 0) - meanT;
      denominator += dt * dt;
      mx += dt * (this.samples[offset] ?? 0);
      my += dt * (this.samples[offset + 1] ?? 0);
      mz += dt * (this.samples[offset + 2] ?? 0);
    }
    return denominator > 1e-9 ? target.set(mx, my, mz).divideScalar(denominator) : target;
  }

  /**
   * Returns the array offset of a sample by age.
   *
   * @param age 0 for the newest.
   * @returns Offset.
   */
  private sampleOffset(age: number): number {
    const index = (this.head - 1 - age + VR_VELOCITY_TRACKER_SAMPLES * 2) % VR_VELOCITY_TRACKER_SAMPLES;
    return index * 4;
  }

  /**
   * Returns a sample's time by age.
   *
   * @param age 0 for the newest.
   * @returns Seconds.
   */
  private sampleTime(age: number): number {
    return this.samples[this.sampleOffset(age) + 3] ?? 0;
  }
}
