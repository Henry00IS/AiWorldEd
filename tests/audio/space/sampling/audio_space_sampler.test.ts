import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';
import {
  AUDIO_SPACE_SETTLED_SAMPLES_PER_FRAME,
  AudioSpaceSampler,
} from '@/audio/space/sampling/audio_space_sampler.js';
import { AUDIO_SPACE_CYCLE_DIRECTION_COUNT } from '@/audio/space/sampling/audio_space_sphere_directions.js';
import { createTestRoom } from '../audio_space_test_scene.js';

describe('AudioSpaceSampler', () => {
  it('drops to a trickle once it stood still for a whole cycle and speeds up again when moved', () => {
    const scene = new AudioSpaceRayScene();
    scene.prepare(createTestRoom(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 3, 3)));
    const sampler = new AudioSpaceSampler();
    sampler.reset(new THREE.Vector3(0, 1.5, 0), 0);
    for (let sample = 0; sample < 2 * AUDIO_SPACE_CYCLE_DIRECTION_COUNT; sample++) {
      sampler.moveTo(new THREE.Vector3(0.01, 1.5, 0));
      sampler.traceNext(scene);
    }
    expect(sampler.getSamplesWanted(8)).toBe(AUDIO_SPACE_SETTLED_SAMPLES_PER_FRAME);
    sampler.moveTo(new THREE.Vector3(1, 1.5, 0));
    expect(sampler.getSamplesWanted(8)).toBe(8);
  });

  it('records diffuse bounces whose mean follows the room size', () => {
    const scene = new AudioSpaceRayScene();
    scene.prepare(createTestRoom(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 4, 5)));
    const sampler = new AudioSpaceSampler();
    sampler.reset(new THREE.Vector3(1, 2.5, -2), 0);
    for (let sample = 0; sample < AUDIO_SPACE_CYCLE_DIRECTION_COUNT; sample++) sampler.traceNext(scene);
    const estimate = sampler.getEstimate();
    expect(estimate.sampleCount).toBe(AUDIO_SPACE_CYCLE_DIRECTION_COUNT);
    expect(Math.abs(estimate.acoustics.meanFreePath - 1600 / 360) / (1600 / 360)).toBeLessThan(0.1);
  });
});
