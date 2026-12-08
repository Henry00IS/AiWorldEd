import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';
import { AudioSpaceSceneChangeTracker } from '@/audio/space/ray/audio_space_scene_change_tracker.js';
import { createTestBox } from '../audio_space_test_scene.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

describe('AudioSpaceSceneChangeTracker', () => {
  it('reports nothing for the first world, then added, moved, rebuilt, and removed objects', () => {
    const scene = new AudioSpaceRayScene();
    const tracker = new AudioSpaceSceneChangeTracker();
    const wall = createTestBox(1, 4, 10, at(5, 2, 0));
    const meshes = [wall];
    expect(refresh(scene, tracker, meshes)).toHaveLength(0);
    expect(refresh(scene, tracker, meshes)).toHaveLength(0);
    const building = createTestBox(10, 10, 10, at(-20, 5, 0));
    meshes.push(building);
    expect(refresh(scene, tracker, meshes).map((sphere) => sphere.center.x)).toEqual([-20]);
    wall.position.x = 8;
    wall.updateMatrixWorld(true);
    expect(refresh(scene, tracker, meshes).map((sphere) => sphere.center.x)).toEqual([5, 8]);
    wall.geometry = new THREE.BoxGeometry(1, 4, 10);
    expect(refresh(scene, tracker, meshes)).toHaveLength(2);
    meshes.splice(1, 1);
    expect(refresh(scene, tracker, meshes).map((sphere) => sphere.center.x)).toEqual([-20]);
  });

  it('ignores small objects moving around', () => {
    const scene = new AudioSpaceRayScene();
    const tracker = new AudioSpaceSceneChangeTracker();
    const balls = Array.from({ length: 200 }, (_, index) => createTestBox(0.4, 0.4, 0.4, at(index, 1, 0)));
    refresh(scene, tracker, balls);
    balls.forEach((ball) => ((ball.position.y += 3), ball.updateMatrixWorld(true)));
    expect(refresh(scene, tracker, balls)).toHaveLength(0);
  });
});

/**
 * Prepares the scene and returns the tracker's changes.
 *
 * @param scene Ray scene.
 * @param tracker Change tracker.
 * @param meshes World meshes.
 * @returns Changed spheres.
 */
function refresh(
  scene: AudioSpaceRayScene,
  tracker: AudioSpaceSceneChangeTracker,
  meshes: THREE.Mesh[],
): readonly THREE.Sphere[] {
  scene.prepare(meshes);
  return tracker.update(scene);
}
