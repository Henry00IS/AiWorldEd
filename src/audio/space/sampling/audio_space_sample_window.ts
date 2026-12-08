import { AUDIO_SPACE_CYCLE_DIRECTION_COUNT } from '@/audio/space/sampling/audio_space_sphere_directions.js';

/** Bounce segments stored per primary sample. */
export const AUDIO_SPACE_BOUNCES_PER_SAMPLE = 2;

/** Slot has never been traced. */
export const AUDIO_SPACE_SAMPLE_EMPTY = 0;

/** Ray hit solid geometry within range. */
export const AUDIO_SPACE_SAMPLE_HIT = 1;

/** Ray left the probe range without a hit (open air). */
export const AUDIO_SPACE_SAMPLE_ESCAPED = 2;

/**
 * Temporal window of ray samples around one probe point: one slot per cycle
 * direction, overwritten as sweeps come around again, so the window always
 * holds the latest cycle (about the last few hundred milliseconds).
 */
export class AudioSpaceSampleWindow {
  private readonly primaryStates = new Uint8Array(AUDIO_SPACE_CYCLE_DIRECTION_COUNT);
  private readonly primaryDistances = new Float32Array(AUDIO_SPACE_CYCLE_DIRECTION_COUNT);
  private readonly primaryCosines = new Float32Array(AUDIO_SPACE_CYCLE_DIRECTION_COUNT);
  private readonly bounceStates = new Uint8Array(AUDIO_SPACE_CYCLE_DIRECTION_COUNT * AUDIO_SPACE_BOUNCES_PER_SAMPLE);
  private readonly bounceDistances = new Float32Array(
    AUDIO_SPACE_CYCLE_DIRECTION_COUNT * AUDIO_SPACE_BOUNCES_PER_SAMPLE,
  );
  private filledSlotCount = 0;
  private writesSinceRead = 0;

  /** Forgets every sample. */
  clear(): void {
    this.primaryStates.fill(AUDIO_SPACE_SAMPLE_EMPTY);
    this.bounceStates.fill(AUDIO_SPACE_SAMPLE_EMPTY);
    this.filledSlotCount = 0;
    this.writesSinceRead = 0;
  }

  /**
   * Stores the primary ray of a slot and clears its bounces.
   *
   * @param slot Cycle slot.
   * @param state Hit or escaped.
   * @param distance Hit distance, or the probe range when escaped.
   * @param cosine Absolute cosine between ray and hit normal (1 when escaped).
   */
  writePrimary(slot: number, state: number, distance: number, cosine: number): void {
    if (this.primaryStates[slot] === AUDIO_SPACE_SAMPLE_EMPTY) {
      this.filledSlotCount++;
    }
    this.primaryStates[slot] = state;
    this.primaryDistances[slot] = distance;
    this.primaryCosines[slot] = cosine;
    const bounceBase = slot * AUDIO_SPACE_BOUNCES_PER_SAMPLE;
    this.bounceStates.fill(AUDIO_SPACE_SAMPLE_EMPTY, bounceBase, bounceBase + AUDIO_SPACE_BOUNCES_PER_SAMPLE);
    this.writesSinceRead++;
  }

  /**
   * Stores one bounce segment of a slot.
   *
   * @param slot Cycle slot.
   * @param bounceIndex Bounce number (0-based).
   * @param state Hit or escaped.
   * @param distance Segment length, or the probe range when escaped.
   */
  writeBounce(slot: number, bounceIndex: number, state: number, distance: number): void {
    const offset = slot * AUDIO_SPACE_BOUNCES_PER_SAMPLE + bounceIndex;
    this.bounceStates[offset] = state;
    this.bounceDistances[offset] = distance;
  }

  /**
   * Returns how many slots hold a sample.
   *
   * @returns Filled slot count.
   */
  getFilledSlotCount(): number {
    return this.filledSlotCount;
  }

  /**
   * Returns how many primary samples arrived since the last {@link markRead}.
   *
   * @returns Write count.
   */
  getWritesSinceRead(): number {
    return this.writesSinceRead;
  }

  /** Marks the current samples as consumed by an estimate. */
  markRead(): void {
    this.writesSinceRead = 0;
  }

  /**
   * Returns the primary state of a slot.
   *
   * @param slot Cycle slot.
   * @returns Empty, hit or escaped.
   */
  readPrimaryState(slot: number): number {
    return this.primaryStates[slot] ?? AUDIO_SPACE_SAMPLE_EMPTY;
  }

  /**
   * Returns the primary distance of a slot.
   *
   * @param slot Cycle slot.
   * @returns Distance in world units.
   */
  readPrimaryDistance(slot: number): number {
    return this.primaryDistances[slot] ?? 0;
  }

  /**
   * Returns the primary hit cosine of a slot.
   *
   * @param slot Cycle slot.
   * @returns Absolute cosine in 0..1.
   */
  readPrimaryCosine(slot: number): number {
    return this.primaryCosines[slot] ?? 1;
  }

  /**
   * Returns the state of one bounce segment.
   *
   * @param slot Cycle slot.
   * @param bounceIndex Bounce number.
   * @returns Empty, hit or escaped.
   */
  readBounceState(slot: number, bounceIndex: number): number {
    return this.bounceStates[slot * AUDIO_SPACE_BOUNCES_PER_SAMPLE + bounceIndex] ?? AUDIO_SPACE_SAMPLE_EMPTY;
  }

  /**
   * Returns the length of one bounce segment.
   *
   * @param slot Cycle slot.
   * @param bounceIndex Bounce number.
   * @returns Segment length.
   */
  readBounceDistance(slot: number, bounceIndex: number): number {
    return this.bounceDistances[slot * AUDIO_SPACE_BOUNCES_PER_SAMPLE + bounceIndex] ?? 0;
  }
}
