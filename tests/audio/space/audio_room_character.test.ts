import { describe, expect, it } from 'vitest';
import {
  AUDIO_ROOM_AVERAGE_ABSORPTION,
  AUDIO_ROOM_CHARACTER_OPEN,
  AUDIO_ROOM_CHARACTER_SMALL,
  blendAudioRoomCharacters,
  buildRoomCharacterFromAcoustics,
  computeEyringRt60Seconds,
  computeMeanFreePath,
  type AudioRoomAcoustics,
} from '@/audio/space/audio_room_character.js';

describe('room acoustics formulas', () => {
  it('uses mfp = 4V/S and falls back to the minimum extent for no surface', () => {
    expect(computeMeanFreePath(400, 360)).toBeCloseTo(1600 / 360, 9);
    expect(computeMeanFreePath(10, 0)).toBeGreaterThan(0);
  });

  it('gives Eyring RT60 close to Sabine for low absorption and longer tails for bigger rooms', () => {
    const sabine = (0.161 * 400) / (360 * 0.05);
    expect(computeEyringRt60Seconds(400, 360, 0.05)).toBeCloseTo(sabine, 0);
    expect(computeEyringRt60Seconds(8000, 2400, AUDIO_ROOM_AVERAGE_ABSORPTION)).toBeGreaterThan(
      computeEyringRt60Seconds(400, 360, AUDIO_ROOM_AVERAGE_ABSORPTION),
    );
  });

  it('stays finite for full absorption, zero surface and bad input', () => {
    [
      computeEyringRt60Seconds(100, 100, 1),
      computeEyringRt60Seconds(100, 0, 0.2),
      computeEyringRt60Seconds(Number.NaN, 10, Number.NaN),
    ].forEach((value) => expect(Number.isFinite(value)).toBe(true));
  });
});

describe('buildRoomCharacterFromAcoustics', () => {
  it('makes large even chambers wetter with longer tails than small boxes', () => {
    const small = buildRoomCharacterFromAcoustics(createAcoustics(3, 3, 0.4));
    const large = buildRoomCharacterFromAcoustics(createAcoustics(20, 30, 2.5));
    expect(large.wetGain).toBeGreaterThan(small.wetGain);
    expect(large.tailDelayScale).toBeGreaterThan(small.tailDelayScale);
    expect(small.wetGain).toBeGreaterThanOrEqual(0.08);
    expect(large.wetGain).toBeLessThanOrEqual(0.22);
  });
});

describe('blendAudioRoomCharacters', () => {
  it('returns the ends at 0 and 1, the middle at 0.5, and clamps outside', () => {
    expect(blendAudioRoomCharacters(AUDIO_ROOM_CHARACTER_SMALL, AUDIO_ROOM_CHARACTER_OPEN, 0)).toEqual(
      AUDIO_ROOM_CHARACTER_SMALL,
    );
    expect(blendAudioRoomCharacters(AUDIO_ROOM_CHARACTER_SMALL, AUDIO_ROOM_CHARACTER_OPEN, 2)).toEqual(
      AUDIO_ROOM_CHARACTER_OPEN,
    );
    const middle = blendAudioRoomCharacters(AUDIO_ROOM_CHARACTER_SMALL, AUDIO_ROOM_CHARACTER_OPEN, 0.5);
    expect(middle.wetGain).toBeCloseTo((AUDIO_ROOM_CHARACTER_SMALL.wetGain + AUDIO_ROOM_CHARACTER_OPEN.wetGain) / 2, 9);
    expect(blendAudioRoomCharacters(AUDIO_ROOM_CHARACTER_SMALL, AUDIO_ROOM_CHARACTER_OPEN, Number.NaN)).toEqual(
      AUDIO_ROOM_CHARACTER_SMALL,
    );
  });
});

/**
 * Builds an isotropic acoustics record.
 *
 * @param meanFreePath Mean free path.
 * @param extent Room extent along each axis.
 * @param rt60 RT60 seconds.
 * @returns Acoustics record.
 */
function createAcoustics(meanFreePath: number, extent: number, rt60: number): AudioRoomAcoustics {
  return {
    volume: extent ** 3,
    surfaceArea: 6 * extent ** 2,
    meanFreePath,
    anisotropy: 1,
    shortMean: extent,
    longTotal: extent,
    estimatedRt60Seconds: rt60,
  };
}
