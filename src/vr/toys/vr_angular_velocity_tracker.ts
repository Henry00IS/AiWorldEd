import * as THREE from 'three';

/** Share of a new turn-rate sample in the smoothed rate. */
const VR_ANGULAR_VELOCITY_SMOOTHING = 0.5;

/**
 * How long the fastest recent turn is kept for a throw (people let go as the
 * wrist slows, seconds).
 */
const VR_ANGULAR_VELOCITY_PEAK_SECONDS = 0.1;

/** Fastest turn rate kept (radians per second; tracking glitches go above). */
export const VR_ANGULAR_VELOCITY_MAX = 60;

/**
 * Tracks how fast a hand turns (smoothed angular velocity in world axes), so a
 * thrown toy can keep the wrist's flick: the fastest turn of the last moment,
 * as the wrist is often already slowing when the hand opens.
 */
export class VrAngularVelocityTracker {
  private readonly previous = new THREE.Quaternion();
  private readonly delta = new THREE.Quaternion();
  private readonly sample = new THREE.Vector3();
  private readonly smoothed = new THREE.Vector3();
  private readonly peak = new THREE.Vector3();
  private peakSeconds = Number.NaN;
  private previousSeconds = Number.NaN;

  /**
   * Records an orientation.
   *
   * @param orientation World orientation.
   * @param seconds Time.
   */
  push(orientation: THREE.Quaternion, seconds: number): void {
    const elapsed = seconds - this.previousSeconds;
    if (elapsed > 1e-4) {
      this.rate(orientation, elapsed, this.sample).clampLength(0, VR_ANGULAR_VELOCITY_MAX);
      this.smoothed.lerp(this.sample, VR_ANGULAR_VELOCITY_SMOOTHING);
      this.peakKeep(seconds);
    }
    this.previous.copy(orientation);
    this.previousSeconds = seconds;
  }

  /**
   * Keeps the fastest recent turn, or the current one once that is old.
   *
   * @param seconds Time.
   */
  private peakKeep(seconds: number): void {
    const expired = !(seconds - this.peakSeconds <= VR_ANGULAR_VELOCITY_PEAK_SECONDS);
    if (!expired && this.smoothed.lengthSq() < this.peak.lengthSq()) return;
    this.peak.copy(this.smoothed);
    this.peakSeconds = seconds;
  }

  /**
   * Turn rate from the previous orientation to a new one.
   *
   * @param orientation New orientation.
   * @param elapsed Seconds between them.
   * @param target Receives the angular velocity.
   * @returns The target.
   */
  private rate(orientation: THREE.Quaternion, elapsed: number, target: THREE.Vector3): THREE.Vector3 {
    this.delta.copy(this.previous).invert().premultiply(orientation);
    const sign = this.delta.w < 0 ? -1 : 1;
    const halfSine = Math.hypot(this.delta.x, this.delta.y, this.delta.z);
    if (halfSine < 1e-9) return target.set(0, 0, 0);
    const angle = 2 * Math.atan2(halfSine, Math.abs(this.delta.w));
    const scale = (sign * angle) / (halfSine * elapsed);
    return target.set(this.delta.x, this.delta.y, this.delta.z).multiplyScalar(scale);
  }

  /**
   * Returns the fastest recent smoothed angular velocity.
   *
   * @param target Receives it (radians per second, world axes).
   * @returns The target.
   */
  velocity(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.peak);
  }

  /** Forgets the motion. */
  reset(): void {
    this.smoothed.set(0, 0, 0);
    this.peak.set(0, 0, 0);
    this.peakSeconds = Number.NaN;
    this.previousSeconds = Number.NaN;
  }
}
