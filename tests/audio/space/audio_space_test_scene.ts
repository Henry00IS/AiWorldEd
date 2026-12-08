import * as THREE from 'three';
import { expect } from 'vitest';
import { AudioSpaceProbe } from '@/audio/space/audio_space_probe.js';
import type { AudioRoomCharacter } from '@/audio/space/audio_room_character.js';
import type { AudioSpaceRoomEstimate } from '@/audio/space/sampling/audio_space_room_estimator.js';
import { AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';
import { AudioSpaceSampler } from '@/audio/space/sampling/audio_space_sampler.js';
import { AUDIO_SPACE_CYCLE_DIRECTION_COUNT } from '@/audio/space/sampling/audio_space_sphere_directions.js';

/** Wall thickness used by test rooms. */
export const TEST_WALL_THICKNESS = 0.5;

/** Manually advanced clock for deterministic probe tests. */
export interface TestClock {
  /** Current time in milliseconds. */
  now: number;
  /** Reads the current time. */
  read: () => number;
}

/**
 * Creates a manual clock starting at one second.
 *
 * @returns Test clock.
 */
export function createTestClock(): TestClock {
  const clock: TestClock = { now: 1000, read: () => clock.now };
  return clock;
}

/**
 * Builds a box mesh centered at a point, with its world matrix updated.
 *
 * @param sizeX Width.
 * @param sizeY Height.
 * @param sizeZ Depth.
 * @param center Box center.
 * @returns Box mesh.
 */
export function createTestBox(sizeX: number, sizeY: number, sizeZ: number, center: THREE.Vector3): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sizeX, sizeY, sizeZ), new THREE.MeshBasicMaterial());
  mesh.position.copy(center);
  mesh.updateMatrixWorld(true);
  return mesh;
}

/**
 * Builds six wall slabs enclosing an inner box.
 *
 * @param innerMin Inner minimum corner.
 * @param innerMax Inner maximum corner.
 * @returns Wall meshes.
 */
export function createTestRoom(innerMin: THREE.Vector3, innerMax: THREE.Vector3): THREE.Mesh[] {
  const size = new THREE.Vector3().subVectors(innerMax, innerMin);
  const center = new THREE.Vector3().addVectors(innerMin, innerMax).multiplyScalar(0.5);
  const t = TEST_WALL_THICKNESS;
  const outer = size.clone().addScalar(2 * t);
  return [
    createTestBox(t, outer.y, outer.z, new THREE.Vector3(innerMin.x - t / 2, center.y, center.z)),
    createTestBox(t, outer.y, outer.z, new THREE.Vector3(innerMax.x + t / 2, center.y, center.z)),
    createTestBox(outer.x, t, outer.z, new THREE.Vector3(center.x, innerMin.y - t / 2, center.z)),
    createTestBox(outer.x, t, outer.z, new THREE.Vector3(center.x, innerMax.y + t / 2, center.z)),
    createTestBox(outer.x, outer.y, t, new THREE.Vector3(center.x, center.y, innerMin.z - t / 2)),
    createTestBox(outer.x, outer.y, t, new THREE.Vector3(center.x, center.y, innerMax.z + t / 2)),
  ];
}

/**
 * Creates a probe system bound to a fixed mesh list with a manual clock and a
 * generous budget.
 *
 * @param meshes World meshes.
 * @param clock Manual clock.
 * @returns Bound probe system.
 */
export function createTestProbe(meshes: THREE.Mesh[], clock: TestClock = createTestClock()): AudioSpaceProbe {
  const probe = new AudioSpaceProbe({ clock: clock.read, frameBudgetMs: 1000 });
  probe.bind({ getProbeOrigin: () => new THREE.Vector3(), getSolidMeshes: () => meshes });
  probeClocks.set(probe, clock);
  return probe;
}

/** Manual clocks of the probes made by {@link createTestProbe}. */
const probeClocks = new WeakMap<AudioSpaceProbe, TestClock>();

/**
 * Traces a probe point in a fixed scene for one full cycle and returns its
 * estimate, without the field or frame budget around it.
 *
 * @param meshes World meshes.
 * @param origin Probe point.
 * @returns Converged estimate.
 */
export function settleSamplerAt(meshes: THREE.Mesh[], origin: THREE.Vector3): AudioSpaceRoomEstimate {
  const scene = new AudioSpaceRayScene();
  scene.prepare(meshes);
  const sampler = new AudioSpaceSampler();
  sampler.reset(origin, 0);
  for (let sample = 0; sample < AUDIO_SPACE_CYCLE_DIRECTION_COUNT; sample++) {
    sampler.traceNext(scene);
  }
  return sampler.getEstimate();
}

/**
 * Samples a point, then ticks (advancing a manual clock 16 ms per frame when
 * the probe has one) until its cell is committed and eased, and returns the
 * estimate.
 *
 * @param probe Probe system.
 * @param position Sound position.
 * @returns Converged estimate.
 */
export function settleEstimateAt(probe: AudioSpaceProbe, position: THREE.Vector3): AudioSpaceRoomEstimate {
  const clock = probeClocks.get(probe);
  probe.sampleRoomEstimateAt(position);
  for (let frame = 0; frame < AUDIO_SPACE_CYCLE_DIRECTION_COUNT; frame++) {
    if (clock) clock.now += 16;
    probe.tick(16, null);
  }
  return probe.sampleRoomEstimateAt(position);
}

/**
 * Asserts every field of a character is a finite number.
 *
 * @param character Character to check.
 */
export function expectFiniteCharacter(character: AudioRoomCharacter): void {
  Object.values(character).forEach((value) => expect(Number.isFinite(value)).toBe(true));
}

/**
 * Returns the relative difference between two positive numbers.
 *
 * @param a First value.
 * @param b Second value.
 * @returns
 *
 *   |a − b| / max(|a|, |b|).
 */
export function relativeDifference(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-9);
}
