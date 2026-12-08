import { describe, expect, it } from 'vitest';
import { AUDIO_ROOM_CHARACTER_OPEN, AUDIO_ROOM_CHARACTER_SMALL } from '@/audio/space/audio_room_character.js';
import {
  AUDIO_SPACE_FIELD_EASE_MS,
  AUDIO_SPACE_FIELD_REFRESH_AGE_MS,
  AudioSpaceFieldCell,
} from '@/audio/space/field/audio_space_field_cell.js';
import type { AudioSpaceRoomEstimate } from '@/audio/space/sampling/audio_space_room_estimator.js';

describe('AudioSpaceFieldCell', () => {
  it('eases from the old estimate to the new one', () => {
    const cell = new AudioSpaceFieldCell(1);
    cell.commit(createEstimate(AUDIO_ROOM_CHARACTER_SMALL), 0);
    expect(cell.readEstimate(10)?.character).toBe(AUDIO_ROOM_CHARACTER_SMALL);
    cell.commit(createEstimate(AUDIO_ROOM_CHARACTER_OPEN), 1000);
    const start = cell.readEstimate(1000)?.character.wetGain ?? 0;
    const middle = cell.readEstimate(1000 + AUDIO_SPACE_FIELD_EASE_MS / 2)?.character.wetGain ?? 0;
    expect(start).toBeCloseTo(AUDIO_ROOM_CHARACTER_SMALL.wetGain, 9);
    expect(middle).toBeGreaterThan(AUDIO_ROOM_CHARACTER_SMALL.wetGain);
    expect(middle).toBeLessThan(AUDIO_ROOM_CHARACTER_OPEN.wetGain);
    expect(cell.readEstimate(1000 + AUDIO_SPACE_FIELD_EASE_MS)?.character).toBe(AUDIO_ROOM_CHARACTER_OPEN);
  });

  it('asks to be traced again when empty, stale, or old', () => {
    const cell = new AudioSpaceFieldCell(1);
    expect(cell.needsRefine(0)).toBe(true);
    cell.commit(createEstimate(AUDIO_ROOM_CHARACTER_SMALL), 0);
    expect(cell.needsRefine(10)).toBe(false);
    expect(cell.needsRefine(AUDIO_SPACE_FIELD_REFRESH_AGE_MS + 1)).toBe(true);
    cell.stale = true;
    expect(cell.needsRefine(10)).toBe(true);
  });
});

/**
 * Builds an estimate around a character.
 *
 * @param character Character.
 * @returns Estimate.
 */
function createEstimate(character: AudioSpaceRoomEstimate['character']): AudioSpaceRoomEstimate {
  return {
    character,
    openness: 0,
    sampleCount: 128,
    acoustics: {
      volume: 1,
      surfaceArea: 6,
      meanFreePath: 0.7,
      anisotropy: 1,
      shortMean: 1,
      longTotal: 1,
      estimatedRt60Seconds: 0.2,
    },
  };
}
