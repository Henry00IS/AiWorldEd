import * as THREE from 'three';
import { createAudioSpaceOcclusion, type AudioSpaceOcclusion } from '@/audio/space/occlusion/audio_space_occluder.js';

/** Occlusions kept for reuse. */
const CACHE_SLOTS = 8;

/** A cached occlusion stays valid this long (milliseconds). */
export const AUDIO_SPACE_OCCLUSION_REUSE_MS = 100;

/** Positions closer than this count as the same (world units). */
const SAME_POSITION = 0.1;

/** One cached occlusion. */
interface OcclusionSlot {
  source: THREE.Vector3;
  listener: THREE.Vector3;
  atMs: number | null;
  occlusion: AudioSpaceOcclusion;
}

/**
 * Remembers the latest few occlusions so a lasting sound that is placed every
 * frame, or several sounds at one spot, trace their rays only a few times per
 * second.
 */
export class AudioSpaceOcclusionCache {
  private readonly slots: OcclusionSlot[] = Array.from({ length: CACHE_SLOTS }, () => ({
    source: new THREE.Vector3(),
    listener: new THREE.Vector3(),
    atMs: null,
    occlusion: createAudioSpaceOcclusion(),
  }));
  private cursor = 0;

  /**
   * Returns a fresh cached occlusion for the same positions.
   *
   * @param source Sound position.
   * @param listener Listener position.
   * @param nowMs Current time.
   * @returns Cached occlusion, or null.
   */
  find(source: THREE.Vector3, listener: THREE.Vector3, nowMs: number): AudioSpaceOcclusion | null {
    for (const slot of this.slots) {
      if (
        slot.atMs !== null &&
        nowMs - slot.atMs < AUDIO_SPACE_OCCLUSION_REUSE_MS &&
        slot.source.distanceTo(source) < SAME_POSITION &&
        slot.listener.distanceTo(listener) < SAME_POSITION
      ) {
        return slot.occlusion;
      }
    }
    return null;
  }

  /**
   * Claims the oldest slot for a new occlusion.
   *
   * @param source Sound position.
   * @param listener Listener position.
   * @param nowMs Current time.
   * @returns Occlusion record to fill.
   */
  claim(source: THREE.Vector3, listener: THREE.Vector3, nowMs: number): AudioSpaceOcclusion {
    const slot = this.slots[this.cursor] ?? this.slots[0]!;
    this.cursor = (this.cursor + 1) % CACHE_SLOTS;
    slot.source.copy(source);
    slot.listener.copy(listener);
    slot.atMs = nowMs;
    return slot.occlusion;
  }

  /** Forgets every occlusion. */
  clear(): void {
    this.slots.forEach((slot) => {
      slot.atMs = null;
    });
  }
}
