import * as THREE from 'three';
import {
  AUDIO_ROOM_AVERAGE_ABSORPTION,
  AUDIO_ROOM_CHARACTER_VOID,
  AUDIO_ROOM_MIN_EXTENT,
  blendAudioRoomCharacters,
  buildRoomCharacterFromAcoustics,
  computeEyringRt60Seconds,
  computeMeanFreePath,
  type AudioRoomAcoustics,
  type AudioRoomCharacter,
} from '@/audio/space/audio_room_character.js';
import { writeSymmetricEigenvalues } from '@/audio/space/sampling/audio_space_symmetric_eigen.js';
import {
  AUDIO_SPACE_BOUNCES_PER_SAMPLE,
  AUDIO_SPACE_SAMPLE_ESCAPED,
  AUDIO_SPACE_SAMPLE_HIT,
  type AudioSpaceSampleWindow,
} from '@/audio/space/sampling/audio_space_sample_window.js';
import {
  AUDIO_SPACE_CYCLE_DIRECTION_COUNT,
  type AudioSpaceSphereDirections,
} from '@/audio/space/sampling/audio_space_sphere_directions.js';

/** Distance an escaped ray counts as for volume and open area (world units). */
export const AUDIO_SPACE_ESCAPED_RAY_DISTANCE = 24;

/** Smallest hit cosine used for surface weights, so grazing hits stay bounded. */
const MIN_HIT_COSINE = 0.2;

/** Scale from principal variance of area-weighted hits to an extent. */
const EXTENT_FROM_VARIANCE = 10;

/** Openness where the room starts sounding like open air. */
const OUTDOOR_OPENNESS_START = 0.15;

/** Openness where the room sounds fully like open air. */
const OUTDOOR_OPENNESS_FULL = 0.45;

/** Bounce segments needed before their mean fully drives the mean free path. */
const BOUNCE_MEAN_FREE_PATH_HALF_WEIGHT = 32;

/** Room estimate from one probe's sample window. */
export interface AudioSpaceRoomEstimate {
  /** Size and decay measures. */
  acoustics: AudioRoomAcoustics;
  /** Fraction of primary rays that escaped (0 closed room, 1 open air). */
  openness: number;
  /** Primary samples the estimate used. */
  sampleCount: number;
  /** Reverb character for the estimate. */
  character: AudioRoomCharacter;
}

/** Running sums gathered over one window. */
interface AudioSpaceEstimateSums {
  count: number;
  escaped: number;
  volume: number;
  wallArea: number;
  openArea: number;
  bounceLength: number;
  bounceCount: number;
  bounceEscaped: number;
  weight: number;
  sx: number;
  sy: number;
  sz: number;
  sxx: number;
  syy: number;
  szz: number;
  sxy: number;
  sxz: number;
  syz: number;
}

/**
 * Turns a probe's sample window into room acoustics using the statistics of all
 * rays rather than the nearest hits: visible volume (4π/3)·mean(d³), boundary
 * surface 4π·mean(d²/cos θ), openness from escaped rays, the mean free path
 * from 4V/S blended with the mean diffuse bounce length, Eyring decay with open
 * area as full absorption, and principal extents from distance-weighted hit
 * points. A few nearby obstacles change only the few rays that hit them, so
 * pillars or a single close wall barely move the result.
 */
export class AudioSpaceRoomEstimator {
  private readonly direction = new THREE.Vector3();
  private readonly eigenvalues: number[] = [0, 0, 0];
  private readonly sums: AudioSpaceEstimateSums = createEmptySums();

  /**
   * Estimates the room heard from a sample window.
   *
   * @param window Probe samples.
   * @param directions Direction table matching the window slots.
   * @returns Estimate, or the open-air estimate when the window is empty.
   */
  estimate(window: AudioSpaceSampleWindow, directions: AudioSpaceSphereDirections): AudioSpaceRoomEstimate {
    resetSums(this.sums);
    for (let slot = 0; slot < AUDIO_SPACE_CYCLE_DIRECTION_COUNT; slot++) {
      this.accumulateSlot(window, directions, slot);
    }
    if (this.sums.count === 0) {
      return createOpenAirEstimate();
    }
    return this.buildEstimate();
  }

  /**
   * Adds one slot's primary ray and bounces to the sums.
   *
   * @param window Probe samples.
   * @param directions Direction table.
   * @param slot Cycle slot.
   */
  private accumulateSlot(window: AudioSpaceSampleWindow, directions: AudioSpaceSphereDirections, slot: number): void {
    const state = window.readPrimaryState(slot);
    if (state === AUDIO_SPACE_SAMPLE_HIT) {
      directions.read(slot, this.direction);
      this.accumulateHit(window.readPrimaryDistance(slot), window.readPrimaryCosine(slot));
    } else if (state === AUDIO_SPACE_SAMPLE_ESCAPED) {
      this.accumulateEscape();
    } else {
      return;
    }
    this.accumulateBounces(window, slot);
  }

  /**
   * Adds a primary hit: volume, wall area, and the distance-weighted hit point.
   *
   * @param distance Hit distance.
   * @param cosine Absolute hit cosine.
   */
  private accumulateHit(distance: number, cosine: number): void {
    const sums = this.sums;
    const area = (distance * distance) / Math.max(MIN_HIT_COSINE, cosine);
    sums.count++;
    sums.volume += (distance * distance * distance) / 3;
    sums.wallArea += area;
    this.accumulateHitPoint(distance, distance * distance);
  }

  /**
   * Adds the weighted hit point moments used for principal extents. The weight
   * is the squared distance (solid-angle area without the grazing factor), so a
   * few far grazing hits do not swing the long axis.
   *
   * @param distance Hit distance along the scratch direction.
   * @param area Weight of the hit.
   */
  private accumulateHitPoint(distance: number, area: number): void {
    const sums = this.sums;
    const x = this.direction.x * distance;
    const y = this.direction.y * distance;
    const z = this.direction.z * distance;
    sums.weight += area;
    sums.sx += area * x;
    sums.sy += area * y;
    sums.sz += area * z;
    sums.sxx += area * x * x;
    sums.syy += area * y * y;
    sums.szz += area * z * z;
    sums.sxy += area * x * y;
    sums.sxz += area * x * z;
    sums.syz += area * y * z;
  }

  /** Adds an escaped primary ray as open volume and open area. */
  private accumulateEscape(): void {
    const sums = this.sums;
    const distance = AUDIO_SPACE_ESCAPED_RAY_DISTANCE;
    sums.count++;
    sums.escaped++;
    sums.volume += (distance * distance * distance) / 3;
    sums.openArea += distance * distance;
  }

  /**
   * Adds the stored bounce segments of a slot.
   *
   * @param window Probe samples.
   * @param slot Cycle slot.
   */
  private accumulateBounces(window: AudioSpaceSampleWindow, slot: number): void {
    for (let bounce = 0; bounce < AUDIO_SPACE_BOUNCES_PER_SAMPLE; bounce++) {
      const state = window.readBounceState(slot, bounce);
      if (state === AUDIO_SPACE_SAMPLE_HIT) {
        this.sums.bounceLength += window.readBounceDistance(slot, bounce);
        this.sums.bounceCount++;
      } else if (state === AUDIO_SPACE_SAMPLE_ESCAPED) {
        this.sums.bounceEscaped++;
      }
    }
  }

  /**
   * Builds the estimate from the gathered sums.
   *
   * @returns Room estimate.
   */
  private buildEstimate(): AudioSpaceRoomEstimate {
    const sums = this.sums;
    const solidAngle = (4 * Math.PI) / sums.count;
    const volume = sums.volume * solidAngle;
    const surfaceArea = Math.max(1e-3, (sums.wallArea + sums.openArea) * solidAngle);
    const openness = sums.escaped / sums.count;
    const meanFreePath = this.resolveMeanFreePath(computeMeanFreePath(volume, surfaceArea));
    const absorption = this.resolveEffectiveAbsorption(openness);
    const acoustics = this.buildAcoustics(volume, surfaceArea, meanFreePath, absorption);
    const enclosed = buildRoomCharacterFromAcoustics(acoustics);
    const outdoorBlend = THREE.MathUtils.smoothstep(openness, OUTDOOR_OPENNESS_START, OUTDOOR_OPENNESS_FULL);
    const character =
      outdoorBlend >= 1
        ? AUDIO_ROOM_CHARACTER_VOID
        : blendAudioRoomCharacters(enclosed, AUDIO_ROOM_CHARACTER_VOID, outdoorBlend);
    return { acoustics, openness, sampleCount: sums.count, character };
  }

  /**
   * Blends the visible-volume mean free path with the mean diffuse bounce
   * length, trusting bounces more as more of them arrive.
   *
   * @param visibleMeanFreePath 4V/S from primary rays.
   * @returns Mean free path in world units.
   */
  private resolveMeanFreePath(visibleMeanFreePath: number): number {
    const sums = this.sums;
    if (sums.bounceCount === 0) {
      return visibleMeanFreePath;
    }
    const bounceMean = sums.bounceLength / sums.bounceCount;
    const weight = sums.bounceCount / (sums.bounceCount + BOUNCE_MEAN_FREE_PATH_HALF_WEIGHT);
    return visibleMeanFreePath + (bounceMean - visibleMeanFreePath) * weight;
  }

  /**
   * Effective absorption: walls absorb the average amount, and rays that leave
   * the space (primary or bounced) count as fully absorbed.
   *
   * @param openness Escaped primary fraction.
   * @returns Effective absorption coefficient.
   */
  private resolveEffectiveAbsorption(openness: number): number {
    const sums = this.sums;
    const bounceTotal = sums.bounceCount + sums.bounceEscaped;
    const bounceLeak = bounceTotal > 0 ? sums.bounceEscaped / bounceTotal : openness;
    const leak = Math.max(openness, bounceLeak);
    return AUDIO_ROOM_AVERAGE_ABSORPTION + (1 - AUDIO_ROOM_AVERAGE_ABSORPTION) * leak;
  }

  /**
   * Builds the acoustics record with principal extents and Eyring decay.
   *
   * @param volume Estimated volume.
   * @param surfaceArea Estimated boundary surface.
   * @param meanFreePath Mean free path.
   * @param absorption Effective absorption.
   * @returns Acoustics record.
   */
  private buildAcoustics(
    volume: number,
    surfaceArea: number,
    meanFreePath: number,
    absorption: number,
  ): AudioRoomAcoustics {
    const extents = this.resolvePrincipalExtents();
    const shortMean = ((extents[0] ?? 0) + (extents[1] ?? 0)) * 0.5;
    const longTotal = extents[2] ?? AUDIO_ROOM_MIN_EXTENT;
    return {
      volume,
      surfaceArea,
      meanFreePath,
      anisotropy: longTotal / Math.max(shortMean, AUDIO_ROOM_MIN_EXTENT),
      shortMean,
      longTotal,
      estimatedRt60Seconds: computeEyringRt60Seconds((meanFreePath * surfaceArea) / 4, surfaceArea, absorption),
    };
  }

  /**
   * Principal extents (short, middle, long) of the weighted hit points.
   *
   * @returns Ascending extents clamped to a sane range.
   */
  private resolvePrincipalExtents(): number[] {
    const sums = this.sums;
    const weight = Math.max(1e-9, sums.weight);
    const mx = sums.sx / weight;
    const my = sums.sy / weight;
    const mz = sums.sz / weight;
    writeSymmetricEigenvalues(
      sums.sxx / weight - mx * mx,
      sums.syy / weight - my * my,
      sums.szz / weight - mz * mz,
      sums.sxy / weight - mx * my,
      sums.sxz / weight - mx * mz,
      sums.syz / weight - my * mz,
      this.eigenvalues,
    );
    return this.eigenvalues.map(extentFromVariance);
  }
}

/**
 * Converts a principal variance to a clamped extent.
 *
 * @param variance Principal variance.
 * @returns Extent in world units.
 */
function extentFromVariance(variance: number): number {
  const extent = Math.sqrt(Math.max(0, variance) * EXTENT_FROM_VARIANCE);
  return THREE.MathUtils.clamp(extent, AUDIO_ROOM_MIN_EXTENT, AUDIO_SPACE_ESCAPED_RAY_DISTANCE * 2);
}

/**
 * Builds the estimate used when no ray has been traced yet or nothing is near.
 *
 * @returns Open-air estimate.
 */
function createOpenAirEstimate(): AudioSpaceRoomEstimate {
  const extent = AUDIO_SPACE_ESCAPED_RAY_DISTANCE * 2;
  return {
    acoustics: {
      volume: extent * extent * extent,
      surfaceArea: 6 * extent * extent,
      meanFreePath: (2 * extent) / 3,
      anisotropy: 1,
      shortMean: extent,
      longTotal: extent,
      estimatedRt60Seconds: 0.2,
    },
    openness: 1,
    sampleCount: 0,
    character: AUDIO_ROOM_CHARACTER_VOID,
  };
}

/**
 * Creates zeroed estimate sums.
 *
 * @returns Sums record.
 */
function createEmptySums(): AudioSpaceEstimateSums {
  return {
    count: 0,
    escaped: 0,
    volume: 0,
    wallArea: 0,
    openArea: 0,
    bounceLength: 0,
    bounceCount: 0,
    bounceEscaped: 0,
    weight: 0,
    sx: 0,
    sy: 0,
    sz: 0,
    sxx: 0,
    syy: 0,
    szz: 0,
    sxy: 0,
    sxz: 0,
    syz: 0,
  };
}

/**
 * Zeroes every field of the sums.
 *
 * @param sums Sums to reset.
 */
function resetSums(sums: AudioSpaceEstimateSums): void {
  Object.assign(sums, createEmptySums());
}
