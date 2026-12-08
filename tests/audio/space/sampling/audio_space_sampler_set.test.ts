import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  AUDIO_SPACE_SAMPLER_ACTIVE_MS,
  AUDIO_SPACE_SOURCE_SAMPLER_MAXIMUM,
  AudioSpaceSamplerSet,
} from '@/audio/space/sampling/audio_space_sampler_set.js';

describe('AudioSpaceSamplerSet', () => {
  it('reuses the least recently heard source probe once the pool is full', () => {
    const set = new AudioSpaceSamplerSet();
    for (let index = 0; index < AUDIO_SPACE_SOURCE_SAMPLER_MAXIMUM; index++) {
      set.acquireSource(new THREE.Vector3(index * 10, 0, 0), 100 + index);
    }
    set.acquireSource(new THREE.Vector3(500, 0, 0), 200);
    expect(set.findNearestSource(new THREE.Vector3(0, 0, 0), 1)).toBeNull();
    expect(set.findNearestSource(new THREE.Vector3(10, 0, 0), 1)).not.toBeNull();
    expect(set.findNearestSource(new THREE.Vector3(500, 0, 0), 1)).not.toBeNull();
  });

  it('keeps only recently heard probes active', () => {
    const set = new AudioSpaceSamplerSet();
    set.acquireSource(new THREE.Vector3(0, 0, 0), 0);
    set.acquireSource(new THREE.Vector3(20, 0, 0), 3000);
    expect(set.collectActive(AUDIO_SPACE_SAMPLER_ACTIVE_MS + 1, [])).toHaveLength(1);
  });

  it('restarts the listener probe after a teleport but keeps it on small steps', () => {
    const set = new AudioSpaceSamplerSet();
    set.updateListener(new THREE.Vector3(0, 0, 0), 0);
    expect(set.isListenerPlaced()).toBe(true);
    set.updateListener(new THREE.Vector3(1, 0, 0), 10);
    expect(set.listener.origin.x).toBe(1);
    set.updateListener(new THREE.Vector3(100, 0, 0), 20);
    expect(set.listener.getSampleCount()).toBe(0);
  });
});
