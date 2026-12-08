import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AudioSpaceRayScene, createAudioSpaceRayHit } from '@/audio/space/ray/audio_space_ray_scene.js';
import { createTestBox } from '../audio_space_test_scene.js';

/** Ray length used by these tests. */
const RAY_LENGTH = 80;

describe('AudioSpaceRayScene', () => {
  it('finds the same nearest distance as testing every mesh, across random scenes and directions', () => {
    const random = createSeededRandom(7);
    for (let scene = 0; scene < 20; scene++) {
      const meshes = createRandomScene(random, 30);
      const origin = new THREE.Vector3(random() * 20 - 10, random() * 6 - 3, random() * 20 - 10);
      expectMatchesFullTest(meshes, origin, random);
    }
  });

  it('matches a full test inside rotated, non-uniformly scaled groups', () => {
    const random = createSeededRandom(11);
    const group = new THREE.Group();
    group.scale.set(2, 0.5, 3);
    group.rotation.set(0.3, 0.7, -0.2);
    const meshes = createRandomScene(random, 20);
    meshes.slice(0, 6).forEach((mesh) => group.add(mesh));
    group.updateMatrixWorld(true);
    expectMatchesFullTest(meshes, new THREE.Vector3(1, 0.5, -1), random);
  });

  it('reports the world normal of the face it hit, even under a scaled parent', () => {
    const group = new THREE.Group();
    group.scale.set(3, 1, 1);
    const wall = createTestBox(1, 4, 4, new THREE.Vector3(2, 0, 0));
    group.add(wall);
    group.updateMatrixWorld(true);
    const scene = new AudioSpaceRayScene();
    scene.prepare([wall]);
    const hit = createAudioSpaceRayHit();
    expect(scene.traceNearest(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0), RAY_LENGTH, hit)).toBe(true);
    expect(hit.distance).toBeCloseTo(4.5, 5);
    expect(Math.abs(hit.normal.x)).toBeCloseTo(1, 5);
    expect(hit.normal.length()).toBeCloseTo(1, 6);
  });

  it('skips triangle tests on meshes hidden behind a closer hit', () => {
    const near = createTestBox(1, 4, 4, new THREE.Vector3(3, 0, 0));
    const far = createTestBox(1, 4, 4, new THREE.Vector3(30, 0, 0));
    const farRaycast = vi.spyOn(far, 'raycast');
    const scene = new AudioSpaceRayScene();
    scene.prepare([far, near]);
    const hit = createAudioSpaceRayHit();
    scene.traceNearest(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0), RAY_LENGTH, hit);
    expect(hit.distance).toBeCloseTo(2.5, 6);
    expect(farRaycast).not.toHaveBeenCalled();
  });

  it('still tests a far mesh when nearer spheres hold no hit', () => {
    const offRay = createTestBox(1, 1, 1, new THREE.Vector3(4, 0.9, 0.9));
    const far = createTestBox(1, 4, 4, new THREE.Vector3(30, 0, 0));
    const scene = new AudioSpaceRayScene();
    scene.prepare([offRay, far]);
    const hit = createAudioSpaceRayHit();
    expect(scene.traceNearest(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0), RAY_LENGTH, hit)).toBe(true);
    expect(hit.distance).toBeCloseTo(29.5, 6);
  });

  it('misses when nothing is prepared, the ray sees only void, or the hit is beyond the length', () => {
    const scene = new AudioSpaceRayScene();
    const hit = createAudioSpaceRayHit();
    expect(scene.traceNearest(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), RAY_LENGTH, hit)).toBe(false);
    scene.prepare([createTestBox(1, 1, 1, new THREE.Vector3(5, 0, 0))]);
    expect(scene.traceNearest(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), RAY_LENGTH, hit)).toBe(false);
    expect(scene.traceNearest(new THREE.Vector3(), new THREE.Vector3(1, 0, 0), 3, hit)).toBe(false);
  });

  it('skips hidden meshes and meshes on layers the rays do not see', () => {
    const onOtherLayer = createTestBox(1, 4, 4, new THREE.Vector3(3, 0, 0));
    onOtherLayer.layers.set(5);
    const hidden = createTestBox(1, 4, 4, new THREE.Vector3(5, 0, 0));
    hidden.visible = false;
    const visible = createTestBox(1, 4, 4, new THREE.Vector3(9, 0, 0));
    const scene = new AudioSpaceRayScene();
    scene.prepare([onOtherLayer, hidden, visible]);
    expect(scene.getPreparedMeshCount()).toBe(2);
    const hit = createAudioSpaceRayHit();
    scene.traceNearest(new THREE.Vector3(), new THREE.Vector3(1, 0, 0), RAY_LENGTH, hit);
    expect(hit.distance).toBeCloseTo(8.5, 6);
  });

  it('traces instanced meshes through the stock raycast fallback', () => {
    const instanced = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 4, 4), new THREE.MeshBasicMaterial(), 1);
    instanced.setMatrixAt(0, new THREE.Matrix4().makeTranslation(6, 0, 0));
    instanced.computeBoundingSphere();
    instanced.updateMatrixWorld(true);
    const scene = new AudioSpaceRayScene();
    scene.prepare([instanced]);
    const hit = createAudioSpaceRayHit();
    expect(scene.traceNearest(new THREE.Vector3(), new THREE.Vector3(1, 0, 0), RAY_LENGTH, hit)).toBe(true);
    expect(hit.distance).toBeCloseTo(5.5, 5);
  });
});

/**
 * Asserts the scene's nearest distance equals a full double-sided
 * intersectObjects test for several random directions.
 *
 * @param meshes Scene meshes.
 * @param origin Ray origin.
 * @param random Seeded random source.
 */
function expectMatchesFullTest(meshes: THREE.Mesh[], origin: THREE.Vector3, random: () => number): void {
  const scene = new AudioSpaceRayScene();
  scene.prepare(meshes);
  const hit = createAudioSpaceRayHit();
  for (let ray = 0; ray < 12; ray++) {
    const direction = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
    const raycaster = new THREE.Raycaster(origin, direction, 0, RAY_LENGTH);
    const expected = raycaster.intersectObjects(meshes, false)[0]?.distance ?? null;
    const found = scene.traceNearest(origin, direction, RAY_LENGTH, hit);
    expect(found).toBe(expected !== null);
    if (expected !== null) expect(hit.distance).toBeCloseTo(expected, 4);
  }
}

/**
 * Builds random double-sided boxes and spheres of varied size, rotation and
 * scale.
 *
 * @param random Seeded random source.
 * @param count Mesh count.
 * @returns Meshes with updated world matrices.
 */
function createRandomScene(random: () => number, count: number): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  for (let index = 0; index < count; index++) {
    const geometry =
      index % 3 === 0
        ? new THREE.SphereGeometry(0.5 + random() * 3, 12, 8)
        : new THREE.BoxGeometry(0.5 + random() * 8, 0.5 + random() * 8, 0.5 + random() * 8);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.position.set(random() * 60 - 30, random() * 20 - 10, random() * 60 - 30);
    mesh.rotation.set(random() * 3, random() * 3, random() * 3);
    mesh.scale.setScalar(0.5 + random() * 2);
    mesh.updateMatrixWorld(true);
    meshes.push(mesh);
  }
  return meshes;
}

/**
 * Builds a deterministic pseudo-random source.
 *
 * @param seed Starting seed.
 * @returns Function returning values in [0, 1).
 */
function createSeededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe('AudioSpaceRayScene short rays inside a large mesh', () => {
  it('hits a near wall of a mesh whose centre lies beyond the ray length', () => {
    const scene = new AudioSpaceRayScene();
    const big = createTestBox(4, 4, 40, new THREE.Vector3(0, 2, -18));
    scene.prepare([big]);
    const hit = createAudioSpaceRayHit();
    expect(scene.traceNearest(new THREE.Vector3(0.3, 2.1, 3.5), new THREE.Vector3(0, 0, -1), 3, hit)).toBe(true);
    expect(hit.distance).toBeCloseTo(1.5, 6);
  });
});
