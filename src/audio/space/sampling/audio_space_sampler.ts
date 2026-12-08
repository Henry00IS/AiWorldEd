import * as THREE from 'three';
import { createAudioSpaceRayHit, type AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';
import {
  AudioSpaceRoomEstimator,
  type AudioSpaceRoomEstimate,
} from '@/audio/space/sampling/audio_space_room_estimator.js';
import {
  AUDIO_SPACE_BOUNCES_PER_SAMPLE,
  AUDIO_SPACE_SAMPLE_EMPTY,
  AUDIO_SPACE_SAMPLE_ESCAPED,
  AUDIO_SPACE_SAMPLE_HIT,
  AudioSpaceSampleWindow,
} from '@/audio/space/sampling/audio_space_sample_window.js';
import {
  AUDIO_SPACE_CYCLE_DIRECTION_COUNT,
  AudioSpaceSphereDirections,
} from '@/audio/space/sampling/audio_space_sphere_directions.js';

/** Maximum length of an acoustic ray (world units). */
export const AUDIO_SPACE_PROBE_RANGE = 64;

/**
 * Samples per frame for a probe whose window is full and which stood still for
 * a whole cycle; it keeps watching for world changes at low cost.
 */
export const AUDIO_SPACE_SETTLED_SAMPLES_PER_FRAME = 1;

/** Movement below this does not count as the probe moving (world units). */
const PROBE_STILL_DISTANCE = 0.05;

/**
 * Distance a bounce starts off its surface, so it does not hit the same face
 * again (world units).
 */
const BOUNCE_SURFACE_OFFSET = 1e-3;

/** Shared direction table: identical on every client. */
const sharedDirections = new AudioSpaceSphereDirections();

/** Shared estimator scratch. */
const sharedEstimator = new AudioSpaceRoomEstimator();

/**
 * One probe point that gathers sphere rays a few at a time into its temporal
 * window and turns them into a room estimate on demand.
 */
export class AudioSpaceSampler {
  readonly origin = new THREE.Vector3();
  private readonly window = new AudioSpaceSampleWindow();
  private readonly direction = new THREE.Vector3();
  private readonly hit = createAudioSpaceRayHit();
  private readonly bounceOrigin = new THREE.Vector3();
  private readonly bounceNormal = new THREE.Vector3();
  private nextSampleIndex = 0;
  private movedThisCycle = true;
  private settled = false;
  private idle = false;
  private estimate: AudioSpaceRoomEstimate | null = null;
  private lastUsedMs = 0;

  /**
   * Moves the probe to a new point and forgets every sample.
   *
   * @param origin New probe point.
   * @param nowMs Current time for recency.
   */
  reset(origin: THREE.Vector3, nowMs: number): void {
    this.origin.copy(origin);
    this.window.clear();
    this.nextSampleIndex = 0;
    this.movedThisCycle = true;
    this.settled = false;
    this.idle = false;
    this.estimate = null;
    this.lastUsedMs = nowMs;
  }

  /**
   * Moves the probe point while keeping its samples, so the window smooths the
   * room over the recent path.
   *
   * @param origin New probe point.
   */
  moveTo(origin: THREE.Vector3): void {
    if (this.origin.distanceToSquared(origin) <= PROBE_STILL_DISTANCE * PROBE_STILL_DISTANCE) {
      return;
    }
    this.origin.copy(origin);
    this.movedThisCycle = true;
    this.settled = false;
  }

  /**
   * Returns how many samples the probe wants this frame: the full rate while it
   * fills or moves, and a trickle once it is settled.
   *
   * @param fullRate Samples per frame for a probe that is still converging.
   * @returns Samples wanted this frame.
   */
  getSamplesWanted(fullRate: number): number {
    return this.settled ? AUDIO_SPACE_SETTLED_SAMPLES_PER_FRAME : fullRate;
  }

  /**
   * Brings a settled probe back to the full rate for a cycle, after the world
   * changed near it.
   */
  wake(): void {
    this.movedThisCycle = true;
    this.settled = false;
  }

  /**
   * Returns the probe to its pool: it stops tracing until it is reset for a new
   * point.
   */
  markIdle(): void {
    this.idle = true;
  }

  /**
   * Tells whether the probe waits in its pool.
   *
   * @returns True after {@link markIdle} until the next reset.
   */
  isIdle(): boolean {
    return this.idle;
  }

  /**
   * Marks the probe as heard now.
   *
   * @param nowMs Current time.
   */
  touch(nowMs: number): void {
    this.lastUsedMs = nowMs;
  }

  /**
   * Returns when the probe was last heard.
   *
   * @returns Time in milliseconds.
   */
  getLastUsedMs(): number {
    return this.lastUsedMs;
  }

  /**
   * Returns how many window slots hold samples.
   *
   * @returns Filled slot count.
   */
  getSampleCount(): number {
    return this.window.getFilledSlotCount();
  }

  /**
   * Traces the next sweep direction and its diffuse bounces, and stores them in
   * the window.
   *
   * @param scene Prepared ray scene.
   */
  traceNext(scene: AudioSpaceRayScene): void {
    const slot = this.nextSampleIndex % AUDIO_SPACE_CYCLE_DIRECTION_COUNT;
    this.advanceSampleIndex();
    sharedDirections.read(slot, this.direction);
    if (!scene.traceNearest(this.origin, this.direction, AUDIO_SPACE_PROBE_RANGE, this.hit)) {
      this.window.writePrimary(slot, AUDIO_SPACE_SAMPLE_ESCAPED, AUDIO_SPACE_PROBE_RANGE, 1);
      this.clearBounces(slot, 0);
      return;
    }
    this.window.writePrimary(
      slot,
      AUDIO_SPACE_SAMPLE_HIT,
      this.hit.distance,
      Math.abs(this.hit.normal.dot(this.direction)),
    );
    this.bounceOrigin.copy(this.origin);
    this.traceBounces(scene, slot);
  }

  /**
   * Steps to the next slot and, at the end of a cycle, settles the probe when
   * it stood still the whole cycle.
   */
  private advanceSampleIndex(): void {
    this.nextSampleIndex = (this.nextSampleIndex + 1) % AUDIO_SPACE_CYCLE_DIRECTION_COUNT;
    if (this.nextSampleIndex !== 0) {
      return;
    }
    this.settled = !this.movedThisCycle;
    this.movedThisCycle = false;
  }

  /**
   * Follows a hit ray through its diffuse bounces. Each bounce leaves the
   * surface on the side the ray arrived from, in a fixed cosine-weighted
   * direction, so the result is the same on every client.
   *
   * @param scene Prepared ray scene.
   * @param slot Window slot of the primary ray.
   */
  private traceBounces(scene: AudioSpaceRayScene, slot: number): void {
    for (let bounce = 0; bounce < AUDIO_SPACE_BOUNCES_PER_SAMPLE; bounce++) {
      this.prepareBounce(slot, bounce);
      if (!scene.traceNearest(this.bounceOrigin, this.direction, AUDIO_SPACE_PROBE_RANGE, this.hit)) {
        this.window.writeBounce(slot, bounce, AUDIO_SPACE_SAMPLE_ESCAPED, AUDIO_SPACE_PROBE_RANGE);
        this.clearBounces(slot, bounce + 1);
        return;
      }
      this.window.writeBounce(slot, bounce, AUDIO_SPACE_SAMPLE_HIT, this.hit.distance + BOUNCE_SURFACE_OFFSET);
    }
  }

  /**
   * Moves the bounce origin to the last hit and turns the scratch direction
   * into the next diffuse bounce direction.
   *
   * @param slot Window slot of the primary ray.
   * @param bounce Bounce index.
   */
  private prepareBounce(slot: number, bounce: number): void {
    this.bounceOrigin.addScaledVector(this.direction, this.hit.distance);
    this.bounceNormal.copy(this.hit.normal);
    if (this.bounceNormal.dot(this.direction) > 0) {
      this.bounceNormal.negate();
    }
    this.bounceOrigin.addScaledVector(this.bounceNormal, BOUNCE_SURFACE_OFFSET);
    sharedDirections.readDiffuseBounce(slot, bounce, this.bounceNormal, this.direction);
  }

  /**
   * Marks the bounces of a slot from an index on as not traced.
   *
   * @param slot Window slot.
   * @param fromBounce First bounce index to clear.
   */
  private clearBounces(slot: number, fromBounce: number): void {
    for (let bounce = fromBounce; bounce < AUDIO_SPACE_BOUNCES_PER_SAMPLE; bounce++) {
      this.window.writeBounce(slot, bounce, AUDIO_SPACE_SAMPLE_EMPTY, 0);
    }
  }

  /**
   * Returns the room estimate for the current window, recomputing it only when
   * new samples arrived.
   *
   * @returns Room estimate.
   */
  getEstimate(): AudioSpaceRoomEstimate {
    if (!this.estimate || this.window.getWritesSinceRead() > 0) {
      this.estimate = sharedEstimator.estimate(this.window, sharedDirections);
      this.window.markRead();
    }
    return this.estimate;
  }
}
