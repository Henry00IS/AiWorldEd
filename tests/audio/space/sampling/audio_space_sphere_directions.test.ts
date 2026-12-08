import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  AUDIO_SPACE_CYCLE_DIRECTION_COUNT,
  AUDIO_SPACE_SWEEP_DIRECTION_COUNT,
  AudioSpaceSphereDirections,
  sweepOrderedFibonacciIndex,
} from '@/audio/space/sampling/audio_space_sphere_directions.js';

describe('AudioSpaceSphereDirections', () => {
  it('visits every one of the 128 directions exactly once per cycle', () => {
    const seen = new Set<number>();
    for (let sample = 0; sample < AUDIO_SPACE_CYCLE_DIRECTION_COUNT; sample++) {
      seen.add(sweepOrderedFibonacciIndex(sample));
    }
    expect(seen.size).toBe(AUDIO_SPACE_CYCLE_DIRECTION_COUNT);
  });

  it('returns unit directions that repeat exactly every cycle', () => {
    const directions = new AudioSpaceSphereDirections();
    const first = new THREE.Vector3();
    const repeat = new THREE.Vector3();
    for (let sample = 0; sample < AUDIO_SPACE_CYCLE_DIRECTION_COUNT; sample++) {
      directions.read(sample, first);
      directions.read(sample + AUDIO_SPACE_CYCLE_DIRECTION_COUNT, repeat);
      expect(first.length()).toBeCloseTo(1, 6);
      expect(repeat.equals(first)).toBe(true);
    }
  });

  it('spreads each sweep of 32 and each group of 8 rays over the whole sphere', () => {
    const directions = new AudioSpaceSphereDirections();
    expect(meanLength(directions, 0, AUDIO_SPACE_SWEEP_DIRECTION_COUNT)).toBeLessThan(0.1);
    for (let start = 0; start < AUDIO_SPACE_CYCLE_DIRECTION_COUNT; start += 8) {
      expect(meanLength(directions, start, 8)).toBeLessThan(0.45);
    }
  });

  it('bounces rays into the hemisphere around the surface normal, the same way every time', () => {
    const directions = new AudioSpaceSphereDirections();
    const normal = new THREE.Vector3(0.3, -0.8, 0.52).normalize();
    const bounce = new THREE.Vector3();
    const again = new THREE.Vector3();
    for (let sample = 0; sample < 256; sample++) {
      directions.readDiffuseBounce(sample, sample % 2, normal, bounce);
      directions.readDiffuseBounce(sample, sample % 2, normal, again);
      expect(bounce.length()).toBeCloseTo(1, 6);
      expect(bounce.dot(normal)).toBeGreaterThanOrEqual(0);
      expect(again.equals(bounce)).toBe(true);
    }
  });
});

/**
 * Returns the length of the mean of a run of directions (0 = evenly spread).
 *
 * @param directions Direction table.
 * @param start First sample index.
 * @param count Run length.
 * @returns Mean vector length.
 */
function meanLength(directions: AudioSpaceSphereDirections, start: number, count: number): number {
  const sum = new THREE.Vector3();
  const direction = new THREE.Vector3();
  for (let sample = start; sample < start + count; sample++) {
    sum.add(directions.read(sample, direction));
  }
  return sum.length() / count;
}
