import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { occludeAudioSpatialPose } from '@/audio/space/occlusion/audio_space_occluded_pose.js';
import { AudioSpaceProbe } from '@/audio/space/audio_space_probe.js';
import { createTestClock, createTestProbe, createTestRoom } from '../audio_space_test_scene.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

describe('occludeAudioSpatialPose', () => {
  it('returns 2D poses unchanged and plays from the sound itself before a listener exists', () => {
    const mono = { mode: 'mono' as const, camera: null, sourcePosition: at(1, 2, 3) };
    expect(occludeAudioSpatialPose(mono, new AudioSpaceProbe())).toBe(mono);
    const pose = { mode: 'spatial3d' as const, camera: new THREE.PerspectiveCamera(), sourcePosition: at(1, 2, 3) };
    const occluded = occludeAudioSpatialPose(pose, new AudioSpaceProbe());
    expect(occluded.sourcePosition.equals(at(1, 2, 3))).toBe(true);
    expect(occluded.occlusion?.gain).toBe(1);
  });
});

describe('AudioSpaceProbe.resolveOcclusion', () => {
  it('reuses a recent occlusion for the same spot and traces again after it expires', () => {
    const clock = createTestClock();
    const probe = createTestProbe(createTestRoom(at(-5, 0, -5), at(5, 3, 5)), clock);
    probe.tick(16, at(0, 1.5, 0));
    const first = probe.resolveOcclusion(at(2, 1.5, 2));
    expect(probe.resolveOcclusion(at(2.02, 1.5, 2))).toBe(first);
    expect(first.gain).toBe(1);
    clock.now += 200;
    const later = probe.resolveOcclusion(at(2.02, 1.5, 2));
    expect(later).not.toBe(first);
    expect(later.apparentPosition.x).toBeCloseTo(2.02, 9);
  });
});
