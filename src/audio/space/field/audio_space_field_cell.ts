import * as THREE from 'three';
import { blendAudioRoomCharacters, type AudioRoomCharacter } from '@/audio/space/audio_room_character.js';
import type { AudioSpaceRoomEstimate } from '@/audio/space/sampling/audio_space_room_estimator.js';
import type { AudioSpaceSampler } from '@/audio/space/sampling/audio_space_sampler.js';

/**
 * Time a cell's reverb takes to ease from its old estimate to a new one
 * (milliseconds).
 */
export const AUDIO_SPACE_FIELD_EASE_MS = 600;

/**
 * A cell's estimate older than this is traced again the next time the cell is
 * heard (milliseconds).
 */
export const AUDIO_SPACE_FIELD_REFRESH_AGE_MS = 20000;

/**
 * One cell of the acoustic field: the converged room estimate at the cell's
 * probe point, when it was made, whether the world changed near it since, and
 * the probe refining it right now, if any.
 */
export class AudioSpaceFieldCell {
  /** Packed cell coordinates. */
  readonly key: number;
  /** Probe point used for the cell's estimate. */
  readonly origin = new THREE.Vector3();
  /** Probe refining the cell right now. */
  refiner: AudioSpaceSampler | null = null;
  /** True when the world changed near the cell since its estimate. */
  stale = false;
  /** When the cell was last heard (milliseconds). */
  lastHeardMs = 0;
  private estimate: AudioSpaceRoomEstimate | null = null;
  private easeFrom: AudioRoomCharacter | null = null;
  private estimatedAtMs = 0;

  /**
   * Creates an empty cell.
   *
   * @param key Packed cell coordinates.
   */
  constructor(key: number) {
    this.key = key;
  }

  /**
   * Tells whether the cell holds a converged estimate.
   *
   * @returns True after the first commit.
   */
  hasEstimate(): boolean {
    return this.estimate !== null;
  }

  /**
   * Tells whether the cell should be traced again.
   *
   * @param nowMs Current time.
   * @returns True when it has no estimate, went stale, or aged out.
   */
  needsRefine(nowMs: number): boolean {
    return !this.estimate || this.stale || nowMs - this.estimatedAtMs > AUDIO_SPACE_FIELD_REFRESH_AGE_MS;
  }

  /**
   * Stores a new converged estimate, easing from what the cell sounded like.
   *
   * @param estimate New estimate (kept by reference).
   * @param nowMs Current time.
   */
  commit(estimate: AudioSpaceRoomEstimate, nowMs: number): void {
    this.easeFrom = this.estimate ? this.readCharacter(this.estimate, nowMs) : null;
    this.estimate = estimate;
    this.estimatedAtMs = nowMs;
    this.stale = false;
  }

  /**
   * Returns the estimate with its character eased from the previous one.
   *
   * @param nowMs Current time.
   * @returns Estimate, or null before the first commit.
   */
  readEstimate(nowMs: number): AudioSpaceRoomEstimate | null {
    const estimate = this.estimate;
    if (!estimate || !this.isEasing(nowMs)) {
      return estimate;
    }
    return { ...estimate, character: this.readCharacter(estimate, nowMs) };
  }

  /**
   * Tells whether the character is still easing toward the latest estimate.
   *
   * @param nowMs Current time.
   * @returns True during the ease.
   */
  private isEasing(nowMs: number): boolean {
    return this.easeFrom !== null && nowMs - this.estimatedAtMs < AUDIO_SPACE_FIELD_EASE_MS;
  }

  /**
   * Returns the eased character at a time.
   *
   * @param estimate Latest estimate.
   * @param nowMs Current time.
   * @returns Character between the previous and latest estimates.
   */
  private readCharacter(estimate: AudioSpaceRoomEstimate, nowMs: number): AudioRoomCharacter {
    if (!this.easeFrom || !this.isEasing(nowMs)) {
      return { ...estimate.character };
    }
    const blend = Math.max(0, nowMs - this.estimatedAtMs) / AUDIO_SPACE_FIELD_EASE_MS;
    return blendAudioRoomCharacters(this.easeFrom, estimate.character, THREE.MathUtils.smoothstep(blend, 0, 1));
  }
}
