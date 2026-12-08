import * as THREE from 'three';
import type { AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';
import type { AudioSpaceRoomEstimate } from '@/audio/space/sampling/audio_space_room_estimator.js';
import type { AudioSpaceSampler } from '@/audio/space/sampling/audio_space_sampler.js';
import type { AudioSpaceSamplerSet } from '@/audio/space/sampling/audio_space_sampler_set.js';
import { AUDIO_SPACE_CYCLE_DIRECTION_COUNT } from '@/audio/space/sampling/audio_space_sphere_directions.js';
import { AudioSpaceFieldCache } from '@/audio/space/field/audio_space_field_cache.js';
import type { AudioSpaceFieldCell } from '@/audio/space/field/audio_space_field_cell.js';
import { AudioSpaceOriginLift } from '@/audio/space/field/audio_space_origin_lift.js';

/** Samples a cell's new probe traces at once before its first estimate. */
export const AUDIO_SPACE_FIELD_PRIME_SAMPLE_COUNT = 8;

/** More changed objects than this in one refresh mark the whole field stale. */
const CHANGE_SPHERE_MAXIMUM = 64;

/**
 * The acoustic field around sounds: each sound's cell keeps its converged room
 * estimate, so sounds in places heard before get a full estimate at once. A
 * cell without an estimate, gone stale, or aged out borrows a probe from the
 * small source pool, which traces it within the frame budget and commits the
 * result, easing from the old estimate.
 */
export class AudioSpaceSourceField {
  private readonly cache = new AudioSpaceFieldCache();
  private readonly lift = new AudioSpaceOriginLift();
  private readonly refining = new Map<AudioSpaceSampler, AudioSpaceFieldCell>();
  private readonly cellCenter = new THREE.Vector3();
  private readonly releaseCell = (cell: AudioSpaceFieldCell): void => this.detach(cell);
  private readonly restartCell = (cell: AudioSpaceFieldCell): void =>
    cell.refiner?.reset(cell.origin, cell.lastHeardMs);

  private readonly samplers: AudioSpaceSamplerSet;

  /**
   * Creates the field over a sampler set whose source pool it borrows.
   *
   * @param samplers Listener and source probes.
   */
  constructor(samplers: AudioSpaceSamplerSet) {
    this.samplers = samplers;
  }

  /**
   * Returns the room estimate for a sound, starting or reusing its cell.
   *
   * @param scene Prepared ray scene.
   * @param position Sound position.
   * @param nowMs Current time.
   * @returns Converged cell estimate when known, else the cell probe's current
   *   one.
   */
  estimateAt(scene: AudioSpaceRayScene, position: THREE.Vector3, nowMs: number): AudioSpaceRoomEstimate {
    const cell = this.cache.cellAt(position, this.releaseCell);
    cell.lastHeardMs = nowMs;
    if (!cell.hasEstimate()) {
      this.cache.readCellCenter(position, this.cellCenter);
      this.lift.resolveCellOrigin(scene, position, this.cellCenter, cell.origin);
    }
    const refiner = cell.needsRefine(nowMs) ? this.refine(scene, cell, nowMs) : null;
    return cell.readEstimate(nowMs) ?? (refiner ?? this.samplers.listener).getEstimate();
  }

  /**
   * Commits every cell whose probe finished a full cycle and frees idle cells.
   *
   * @param nowMs Current time.
   */
  update(nowMs: number): void {
    for (const [sampler, cell] of this.refining) {
      if (sampler.getSampleCount() >= AUDIO_SPACE_CYCLE_DIRECTION_COUNT) {
        cell.commit(sampler.getEstimate(), nowMs);
        this.detach(cell);
      }
    }
    this.cache.sweep(nowMs, this.releaseCell);
  }

  /**
   * Marks the cells near changed objects stale and restarts their probes.
   *
   * @param changes Changed world spheres.
   */
  applyChanges(changes: readonly THREE.Sphere[]): void {
    if (changes.length > CHANGE_SPHERE_MAXIMUM) {
      this.cache.markAllStale(this.restartCell);
      return;
    }
    changes.forEach((sphere) => this.cache.markStaleNear(sphere, this.restartCell));
  }

  /**
   * Returns how many cells the field keeps.
   *
   * @returns Cell count.
   */
  getCellCount(): number {
    return this.cache.getCellCount();
  }

  /** Forgets every cell and probe assignment. */
  clear(): void {
    this.refining.forEach((_cell, sampler) => sampler.markIdle());
    this.refining.clear();
    this.cache.clear();
  }

  /**
   * Gives a cell a probe at its point, taking one from the least recently heard
   * cell when the pool is busy, and primes a cell that has no estimate.
   *
   * @param scene Prepared ray scene.
   * @param cell Cell to refine.
   * @param nowMs Current time.
   * @returns The cell's probe.
   */
  private refine(scene: AudioSpaceRayScene, cell: AudioSpaceFieldCell, nowMs: number): AudioSpaceSampler {
    const sampler = cell.refiner ?? this.attach(cell, nowMs);
    sampler.touch(nowMs);
    if (!cell.hasEstimate()) {
      this.prime(scene, sampler);
    }
    return sampler;
  }

  /**
   * Takes a probe from the pool for a cell, detaching it from the cell it
   * refined before, if any.
   *
   * @param cell Cell to refine.
   * @param nowMs Current time.
   * @returns Probe reset at the cell's point.
   */
  private attach(cell: AudioSpaceFieldCell, nowMs: number): AudioSpaceSampler {
    const sampler = this.samplers.acquireSource(cell.origin, nowMs);
    const previous = this.refining.get(sampler);
    if (previous) previous.refiner = null;
    this.refining.set(sampler, cell);
    cell.refiner = sampler;
    return sampler;
  }

  /**
   * Traces a new probe up to its first estimate.
   *
   * @param scene Prepared ray scene.
   * @param sampler Probe to prime.
   */
  private prime(scene: AudioSpaceRayScene, sampler: AudioSpaceSampler): void {
    for (let sample = sampler.getSampleCount(); sample < AUDIO_SPACE_FIELD_PRIME_SAMPLE_COUNT; sample++) {
      sampler.traceNext(scene);
    }
  }

  /**
   * Returns a cell's probe to the pool.
   *
   * @param cell Cell whose probe is released.
   */
  private detach(cell: AudioSpaceFieldCell): void {
    const sampler = cell.refiner;
    if (!sampler) {
      return;
    }
    this.refining.delete(sampler);
    sampler.markIdle();
    cell.refiner = null;
  }
}
