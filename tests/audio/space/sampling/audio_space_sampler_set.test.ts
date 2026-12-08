import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  AUDIO_SPACE_SAMPLER_ACTIVE_MS,
  AUDIO_SPACE_SOURCE_SAMPLER_MAXIMUM,
  AudioSpaceSamplerSet,
} from '@/audio/space/sampling/audio_space_sampler_set.js';

describe('AudioSpaceSamplerSet', () => {
  it('reuses an idle probe first, then the least recently heard one, once the pool is full', () => {
    const set = new AudioSpaceSamplerSet();
    const probes = Array.from({ length: AUDIO_SPACE_SOURCE_SAMPLER_MAXIMUM }, (_, index) =>
      set.acquireSource(new THREE.Vector3(index * 10, 0, 0), 100 + index),
    );
    probes[3]!.markIdle();
    expect(set.acquireSource(new THREE.Vector3(500, 0, 0), 200)).toBe(probes[3]);
    expect(set.acquireSource(new THREE.Vector3(600, 0, 0), 201)).toBe(probes[0]);
    expect(probes[0]!.origin.x).toBe(600);
  });

  it('leaves idle probes out of the active set', () => {
    const set = new AudioSpaceSamplerSet();
    set.acquireSource(new THREE.Vector3(0, 0, 0), 0).markIdle();
    expect(set.collectActive(10, [])).toHaveLength(0);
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
