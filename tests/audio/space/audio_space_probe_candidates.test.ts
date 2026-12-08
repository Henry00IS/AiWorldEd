import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AudioSpaceProbeCandidates } from '@/audio/space/audio_space_probe_candidates.js';

/** Six world axes the room probe casts along. */
const AXES = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];

describe('AudioSpaceProbeCandidates', () => {
  it('finds the same nearest distance as testing every mesh, across random scenes', () => {
    const random = createSeededRandom(7);
    for (let scene = 0; scene < 25; scene++) {
      const meshes = createRandomScene(random, 30);
      const origin = new THREE.Vector3(random() * 20 - 10, random() * 6 - 3, random() * 20 - 10);
      expectMatchesFullTest(meshes, [], origin);
    }
  });

  it('matches a full test with ignored roots, hidden meshes and nested scaled groups', () => {
    const random = createSeededRandom(11);
    const group = new THREE.Group();
    group.scale.set(2, 0.5, 3);
    group.rotation.set(0.3, 0.7, -0.2);
    const meshes = createRandomScene(random, 20);
    meshes.slice(0, 6).forEach((mesh) => group.add(mesh));
    group.updateMatrixWorld(true);
    meshes[7]?.position.set(0, 0, 0);
    if (meshes[8]) meshes[8].visible = false;
    const ignored = meshes[9] ? [meshes[9], group] : [group];
    expectMatchesFullTest(meshes, ignored, new THREE.Vector3(1, 0.5, -1));
  });

  it('skips triangle tests on meshes hidden behind a closer hit', () => {
    const near = createBox(1, 4, 4, new THREE.Vector3(3, 0, 0));
    const far = createBox(1, 4, 4, new THREE.Vector3(30, 0, 0));
    const farRaycast = vi.spyOn(far, 'raycast');
    const candidates = new AudioSpaceProbeCandidates();
    candidates.prepare([far, near], []);
    const raycaster = createRaycaster(new THREE.Vector3(0, 0, 0), AXES[0] ?? new THREE.Vector3(1, 0, 0));
    expect(candidates.nearestHitDistance(raycaster)).toBeCloseTo(2.5, 6);
    expect(farRaycast).not.toHaveBeenCalled();
  });

  it('still tests a far mesh when nearer spheres hold no hit', () => {
    const offRay = createBox(1, 1, 1, new THREE.Vector3(4, 0.9, 0.9));
    const far = createBox(1, 4, 4, new THREE.Vector3(30, 0, 0));
    const candidates = new AudioSpaceProbeCandidates();
    candidates.prepare([offRay, far], []);
    const raycaster = createRaycaster(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0));
    expect(candidates.nearestHitDistance(raycaster)).toBeCloseTo(29.5, 6);
  });

  it('returns null when nothing is prepared or the ray only sees void', () => {
    const candidates = new AudioSpaceProbeCandidates();
    const raycaster = createRaycaster(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0));
    expect(candidates.nearestHitDistance(raycaster)).toBeNull();
    candidates.prepare([createBox(1, 1, 1, new THREE.Vector3(5, 0, 0))], []);
    expect(candidates.nearestHitDistance(raycaster)).toBeNull();
  });

  it('ignores meshes on layers the raycaster does not see', () => {
    const hidden = createBox(1, 4, 4, new THREE.Vector3(3, 0, 0));
    hidden.layers.set(5);
    const visible = createBox(1, 4, 4, new THREE.Vector3(9, 0, 0));
    const candidates = new AudioSpaceProbeCandidates();
    candidates.prepare([hidden, visible], []);
    const raycaster = createRaycaster(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0));
    expect(candidates.nearestHitDistance(raycaster)).toBeCloseTo(8.5, 6);
  });
});

/**
 * Asserts the candidates' nearest distance equals a full intersectObjects test
 * on every axis.
 *
 * @param meshes Scene meshes.
 * @param ignored Ignored roots.
 * @param origin Ray origin.
 */
function expectMatchesFullTest(meshes: THREE.Mesh[], ignored: THREE.Object3D[], origin: THREE.Vector3): void {
  const candidates = new AudioSpaceProbeCandidates();
  candidates.prepare(meshes, ignored);
  const eligible = meshes.filter((mesh) => mesh.visible && !isUnder(mesh, ignored));
  AXES.forEach((axis) => {
    const raycaster = createRaycaster(origin, axis);
    const expected = raycaster.intersectObjects(eligible, false)[0]?.distance ?? null;
    expect(candidates.nearestHitDistance(raycaster)).toBe(expected);
  });
}

/**
 * Tells whether an object is one of the roots or nested under one.
 *
 * @param object Object to test.
 * @param roots Roots.
 * @returns True when under a root.
 */
function isUnder(object: THREE.Object3D, roots: THREE.Object3D[]): boolean {
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (roots.includes(current)) return true;
  }
  return false;
}

/**
 * Builds random boxes and spheres of varied size, rotation and scale.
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
 * Builds a box mesh at a position.
 *
 * @param sizeX Width.
 * @param sizeY Height.
 * @param sizeZ Depth.
 * @param position World position.
 * @returns Mesh with updated world matrix.
 */
function createBox(sizeX: number, sizeY: number, sizeZ: number, position: THREE.Vector3): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sizeX, sizeY, sizeZ));
  mesh.position.copy(position);
  mesh.updateMatrixWorld(true);
  return mesh;
}

/**
 * Builds a raycaster with the probe's far limit.
 *
 * @param origin Ray origin.
 * @param direction Unit direction.
 * @returns Raycaster.
 */
function createRaycaster(origin: THREE.Vector3, direction: THREE.Vector3): THREE.Raycaster {
  const raycaster = new THREE.Raycaster(origin, direction);
  raycaster.far = 80;
  return raycaster;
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
