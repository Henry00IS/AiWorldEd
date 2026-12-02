import * as THREE from 'three';

/** Samples kept (enough for ~130 ms at 120 Hz). */
const VR_VELOCITY_TRACKER_SAMPLES = 16;

/** How far back the throw looks for the fastest moment of the swing (seconds). */
export const VR_VELOCITY_TRACKER_PEAK_SECONDS = 0.12;

/** How far back the release velocity looks (seconds). */
export const VR_VELOCITY_TRACKER_WINDOW_SECONDS = 0.08;

/**
 * Tracks a hand's recent world positions and estimates its velocity the way a
 * throw feels: the least-squares slope over the last few frames (one jittery
 * frame does not spoil it), or the fastest short stretch of the swing just
 * before the release when that was faster: people let go while the hand is
 * already slowing down.
 */
export class VrVelocityTracker {
  private readonly samples = new Float64Array(VR_VELOCITY_TRACKER_SAMPLES * 4);
  private count = 0;
  private head = 0;
  private readonly peakVelocity = new THREE.Vector3();
  private readonly stretchVelocity = new THREE.Vector3();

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
   * Estimates the release velocity.
   *
   * @param target Receives the velocity (m/s).
   * @returns The target.
   */
  velocity(target: THREE.Vector3): THREE.Vector3 {
    this.regression(target);
    const regressionSquared = target.lengthSq();
    this.peak(this.peakVelocity);
    return this.peakVelocity.lengthSq() > regressionSquared ? target.copy(this.peakVelocity) : target;
  }

  /**
   * Finds the fastest three-sample stretch in the recent swing.
   *
   * @param target Receives its velocity, or zero.
   * @returns The target.
   */
  private peak(target: THREE.Vector3): THREE.Vector3 {
    target.set(0, 0, 0);
    const newest = this.sampleTime(0);
    let best = 0;
    for (
      let age = 0;
      age + 2 < this.count && newest - this.sampleTime(age + 2) <= VR_VELOCITY_TRACKER_PEAK_SECONDS;
      age++
    ) {
      const speed = this.stretch(age, this.stretchVelocity).lengthSq();
      if (speed > best) {
        best = speed;
        target.copy(this.stretchVelocity);
      }
    }
    return target;
  }

  /**
   * Velocity across three samples, from the older to the newer end.
   *
   * @param age Age of the newer end.
   * @param target Receives the velocity.
   * @returns The target.
   */
  private stretch(age: number, target: THREE.Vector3): THREE.Vector3 {
    const newer = this.sampleOffset(age);
    const older = this.sampleOffset(age + 2);
    const seconds = (this.samples[newer + 3] ?? 0) - (this.samples[older + 3] ?? 0);
    if (seconds <= 1e-6) return target.set(0, 0, 0);
    target.set(
      (this.samples[newer] ?? 0) - (this.samples[older] ?? 0),
      (this.samples[newer + 1] ?? 0) - (this.samples[older + 1] ?? 0),
      (this.samples[newer + 2] ?? 0) - (this.samples[older + 2] ?? 0),
    );
    return target.divideScalar(seconds);
  }

  /**
   * Estimates the velocity over the recent window.
   *
   * @param target Destination (zero with too few samples).
   * @returns The target.
   */
  private regression(target: THREE.Vector3): THREE.Vector3 {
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
