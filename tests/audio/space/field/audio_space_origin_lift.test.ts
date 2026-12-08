import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';
import { AudioSpaceOriginLift } from '@/audio/space/field/audio_space_origin_lift.js';
import { createTestBox, createTestRoom } from '../audio_space_test_scene.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

describe('AudioSpaceOriginLift', () => {
  it('lifts a point on the floor to ear height but stays under a low ceiling', () => {
    const scene = new AudioSpaceRayScene();
    scene.prepare(createTestRoom(at(-3, 0, -3), at(3, 0.6, 3)));
    expect(new AudioSpaceOriginLift().lift(scene, at(0, 0, 0), new THREE.Vector3()).y).toBeCloseTo(0.5, 6);
    scene.prepare(createTestRoom(at(-3, 0, -3), at(3, 3, 3)));
    expect(new AudioSpaceOriginLift().lift(scene, at(0, 0, 0), new THREE.Vector3()).y).toBeCloseTo(1, 6);
  });

  it('uses the cell point when the sound can reach it and stops short of a wall in between', () => {
    const scene = new AudioSpaceRayScene();
    scene.prepare([...createTestRoom(at(-6, 0, -6), at(6, 3, 6)), createTestBox(0.5, 3, 12, at(0.5, 1.5, 0))]);
    const lift = new AudioSpaceOriginLift();
    expect(lift.resolveCellOrigin(scene, at(-1.5, 0, 0.5), at(-1, 1, 1), new THREE.Vector3()).toArray()).toEqual([
      -1, 1, 1,
    ]);
    const blocked = lift.resolveCellOrigin(scene, at(-0.3, 1, 1), at(1, 1, 1), new THREE.Vector3());
    expect(blocked.x).toBeLessThan(0.25);
  });
});
