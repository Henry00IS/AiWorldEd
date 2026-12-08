import type * as THREE from 'three';
import { AudioSpaceSampler } from '@/audio/space/sampling/audio_space_sampler.js';

/** Most probe points kept for sound sources besides the listener. */
export const AUDIO_SPACE_SOURCE_SAMPLER_MAXIMUM = 6;

/** A source probe heard within this time keeps refining (milliseconds). */
export const AUDIO_SPACE_SAMPLER_ACTIVE_MS = 4000;

/** A listener jump longer than this restarts its window (world units). */
const LISTENER_RESET_DISTANCE = 8;

/** The listener probe plus a small least-recently-heard pool of source probes. */
export class AudioSpaceSamplerSet {
  readonly listener = new AudioSpaceSampler();
  private readonly sources: AudioSpaceSampler[] = [];
  private hasListener = false;

  /** Forgets the listener and every source probe. */
  clear(): void {
    this.sources.length = 0;
    this.hasListener = false;
  }

  /**
   * Tells whether the listener probe has a position.
   *
   * @returns True after the first listener update.
   */
  isListenerPlaced(): boolean {
    return this.hasListener;
  }

  /**
   * Moves the listener probe, restarting it after a long jump.
   *
   * @param position Listener world position.
   * @param nowMs Current time.
   */
  updateListener(position: THREE.Vector3, nowMs: number): void {
    if (!this.hasListener || this.listener.origin.distanceTo(position) > LISTENER_RESET_DISTANCE) {
      this.listener.reset(position, nowMs);
      this.hasListener = true;
    }
    this.listener.moveTo(position);
    this.listener.touch(nowMs);
  }

  /**
   * Returns a fresh source probe at a point, reusing an idle or the least
   * recently heard one when the pool is full.
   *
   * @param origin Probe point.
   * @param nowMs Current time.
   * @returns Reset probe.
   */
  acquireSource(origin: THREE.Vector3, nowMs: number): AudioSpaceSampler {
    const sampler =
      this.sources.length < AUDIO_SPACE_SOURCE_SAMPLER_MAXIMUM ? this.appendSource() : this.leastRecentSource();
    sampler.reset(origin, nowMs);
    return sampler;
  }

  /**
   * Collects the probes that should keep refining: the listener and every
   * source heard recently.
   *
   * @param nowMs Current time.
   * @param target Receives the probes.
   * @returns The target list.
   */
  collectActive(nowMs: number, target: AudioSpaceSampler[]): AudioSpaceSampler[] {
    target.length = 0;
    if (this.hasListener) {
      target.push(this.listener);
    }
    for (let index = 0; index < this.sources.length; index++) {
      const sampler = this.sources[index];
      if (sampler && !sampler.isIdle() && nowMs - sampler.getLastUsedMs() <= AUDIO_SPACE_SAMPLER_ACTIVE_MS) {
        target.push(sampler);
      }
    }
    return target;
  }

  /**
   * Adds a new source probe to the pool.
   *
   * @returns New probe.
   */
  private appendSource(): AudioSpaceSampler {
    const sampler = new AudioSpaceSampler();
    this.sources.push(sampler);
    return sampler;
  }

  /**
   * Returns an idle source probe, or else the one heard longest ago.
   *
   * @returns Probe to reuse.
   */
  private leastRecentSource(): AudioSpaceSampler {
    let oldest = this.sources[0] ?? this.appendSource();
    for (let index = 1; index < this.sources.length && !oldest.isIdle(); index++) {
      const sampler = this.sources[index];
      if (sampler && (sampler.isIdle() || sampler.getLastUsedMs() < oldest.getLastUsedMs())) {
        oldest = sampler;
      }
    }
    return oldest;
  }
}
