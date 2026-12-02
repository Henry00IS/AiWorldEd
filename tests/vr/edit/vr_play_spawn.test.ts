import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { vrPlaySpawnPlace, vrPlaySpawnYaw } from '@/vr/edit/vr_play_spawn.js';

describe('vrPlaySpawn', () => {
  it('faces the spawn where the head looks, level', () => {
    const camera = new THREE.PerspectiveCamera();
    expect(Math.abs(vrPlaySpawnYaw(camera))).toBeCloseTo(Math.PI);
    camera.lookAt(1, -0.5, 0);
    expect(vrPlaySpawnYaw(camera)).toBeCloseTo(Math.PI / 2);
  });

  it('places the spawn at a copy of the feet', () => {
    const target = { spawnPlace: vi.fn() };
    const feet = new THREE.Vector3(1, 0, 2);
    const camera = new THREE.PerspectiveCamera();
    camera.lookAt(0, 0, 1);
    vrPlaySpawnPlace(target, feet, camera);
    const [placed, yaw] = target.spawnPlace.mock.calls[0] ?? [];
    expect(placed).toEqual(feet);
    expect(placed).not.toBe(feet);
    expect(yaw).toBeCloseTo(0);
  });
});
