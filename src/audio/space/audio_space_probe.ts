import * as THREE from 'three';
import { AUDIO_ROOM_CHARACTER_VOID, type AudioRoomCharacter } from '@/audio/space/audio_room_character.js';
import { AudioSpaceFrameBudget, type AudioSpaceClock } from '@/audio/space/budget/audio_space_frame_budget.js';
import { AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';
import { AudioSpaceSceneChangeTracker } from '@/audio/space/ray/audio_space_scene_change_tracker.js';
import {
  AUDIO_SPACE_FIELD_PRIME_SAMPLE_COUNT,
  AudioSpaceSourceField,
} from '@/audio/space/field/audio_space_source_field.js';
import { AUDIO_SPACE_FIELD_CHANGE_MARGIN } from '@/audio/space/field/audio_space_field_cache.js';
import {
  AudioSpaceOccluder,
  createAudioSpaceOcclusion,
  type AudioSpaceOcclusion,
} from '@/audio/space/occlusion/audio_space_occluder.js';
import { AudioSpaceOcclusionCache } from '@/audio/space/occlusion/audio_space_occlusion_cache.js';
import { AudioSpaceRoomGrid } from '@/audio/space/grid/audio_space_room_grid.js';
import type { SolidModel } from '@/solid/model/solid_model.js';
import { AudioSpaceSampler } from '@/audio/space/sampling/audio_space_sampler.js';
import { AudioSpaceListenerShare } from '@/audio/space/routing/audio_space_listener_share.js';
import type { AudioSpaceRoomEstimate } from '@/audio/space/sampling/audio_space_room_estimator.js';
import { AudioSpaceSamplerSet } from '@/audio/space/sampling/audio_space_sampler_set.js';

/** Providers for the world-space audio room probes. */
export interface AudioSpaceProbeProviders {
  /**
   * Returns the world origin to probe from (selection pivot preferred).
   *
   * @returns Probe origin in world space.
   */
  getProbeOrigin: () => THREE.Vector3;

  /**
   * Returns meshes that represent solid world geometry (not the void).
   *
   * @returns Candidate solid meshes.
   */
  getSolidMeshes: () => readonly THREE.Mesh[];

  /**
   * Returns the solid models whose brushes split the world into rooms.
   *
   * @returns Solid models (none disables rooms).
   */
  getSolidModels?: () => readonly SolidModel[];

  /**
   * Tells whether the user is dragging or transforming right now, so acoustic
   * work waits.
   *
   * @returns True while an edit interaction is active.
   */
  isEditingBusy?: () => boolean;
}

/** Options for a room probe system. */
export interface AudioSpaceProbeOptions {
  /** Millisecond clock (defaults to performance.now). */
  clock?: AudioSpaceClock;
  /** Normal per-frame budget in milliseconds. */
  frameBudgetMs?: number;
}

/** How often the prepared mesh list is rebuilt from the world (milliseconds). */
export const AUDIO_SPACE_SCENE_REFRESH_MS = 250;

/** Rays one probe may trace per frame (a full cycle in about 16 frames). */
export const AUDIO_SPACE_RAYS_PER_PROBE_PER_FRAME = 8;

/** Part of the frame budget the probes may use before room grid work. */
const PROBE_BUDGET_SHARE = 0.7;

/** A sound within this distance of a probe uses that probe (world units). */
const PROBE_REUSE_RADIUS = 2.5;

/**
 * Room acoustics heard around sounds and the listener. Each probe point traces
 * fixed sphere directions a few per frame inside a strict time budget that
 * yields to editing, keeps the latest cycle as a temporal window, and turns all
 * distances into a robust room estimate.
 */
export class AudioSpaceProbe {
  private providers: AudioSpaceProbeProviders | null = null;
  private readonly clock: AudioSpaceClock;
  private readonly budget: AudioSpaceFrameBudget;
  private readonly scene = new AudioSpaceRayScene();
  private readonly samplers = new AudioSpaceSamplerSet();
  private readonly activeSamplers: AudioSpaceSampler[] = [];
  private readonly changes = new AudioSpaceSceneChangeTracker();
  private readonly field = new AudioSpaceSourceField(this.samplers);
  private readonly unboundSampler = new AudioSpaceSampler();
  private readonly listenerShare = new AudioSpaceListenerShare();
  private readonly rooms = new AudioSpaceRoomGrid();
  private readonly occluder = new AudioSpaceOccluder();
  private readonly occlusions = new AudioSpaceOcclusionCache();
  private readonly clearOcclusion = createAudioSpaceOcclusion();
  private sceneRefreshedAtMs: number | null = null;

  /**
   * Creates an unbound probe system.
   *
   * @param options Clock and budget overrides.
   */
  constructor(options: AudioSpaceProbeOptions = {}) {
    this.clock = options.clock ?? (() => performance.now());
    this.budget = new AudioSpaceFrameBudget(this.clock, options.frameBudgetMs);
  }

  /**
   * Binds world/selection providers, forgetting every probe.
   *
   * @param providers Probe origin and mesh providers, or null to unbind.
   */
  bind(providers: AudioSpaceProbeProviders | null): void {
    this.providers = providers;
    this.field.clear();
    this.samplers.clear();
    this.changes.clear();
    this.rooms.clear();
    this.occlusions.clear();
    this.sceneRefreshedAtMs = null;
  }

  /**
   * Returns the room character around a sound position: the listener's when the
   * sound is right by the listener, otherwise the sound's field cell.
   *
   * @param worldPosition Sound position.
   * @returns Room character (void when unbound).
   */
  sampleRoomCharacterAt(worldPosition: THREE.Vector3): AudioRoomCharacter {
    if (!this.providers) {
      return AUDIO_ROOM_CHARACTER_VOID;
    }
    return this.sampleRoomEstimateAt(worldPosition).character;
  }

  /**
   * Returns the full room estimate around a sound position, with the same probe
   * reuse as {@link sampleRoomCharacterAt}.
   *
   * @param worldPosition Sound position.
   * @returns Room estimate (open air when unbound).
   */
  sampleRoomEstimateAt(worldPosition: THREE.Vector3): AudioSpaceRoomEstimate {
    if (!this.providers) {
      return this.unboundSampler.getEstimate();
    }
    const nowMs = this.clock();
    this.sceneRefreshIfDue(nowMs);
    if (this.isNearWarmListener(worldPosition)) {
      return this.samplers.listener.getEstimate();
    }
    return this.field.estimateAt(this.scene, worldPosition, nowMs);
  }

  /**
   * Returns how much of a sound's reverb should ring in the listener's room
   * instead of the sound's own room.
   *
   * @param worldPosition Sound position.
   * @returns Share in [0, 1]; 0 before a listener exists.
   */
  resolveListenerShare(worldPosition: THREE.Vector3): number {
    if (!this.providers || !this.samplers.isListenerPlaced()) {
      return 0;
    }
    this.sceneRefreshIfDue(this.clock());
    return this.listenerShare.resolve(this.scene, this.samplers.listener.origin, worldPosition, this.rooms.getMap());
  }

  /**
   * Returns where a sound is heard from and how dimmed and muffled it is:
   * straight when in sight, otherwise through the shortest chain of openings
   * with a muffled leak through thin walls. Reused for 100 ms per spot.
   *
   * @param worldPosition Sound position.
   * @returns Occlusion (shared record; copy what you keep).
   */
  resolveOcclusion(worldPosition: THREE.Vector3): AudioSpaceOcclusion {
    if (!this.providers || !this.samplers.isListenerPlaced()) {
      this.clearOcclusion.apparentPosition.copy(worldPosition);
      return this.clearOcclusion;
    }
    const nowMs = this.clock();
    this.sceneRefreshIfDue(nowMs);
    const listener = this.samplers.listener.origin;
    const cached = this.occlusions.find(worldPosition, listener, nowMs);
    if (cached) {
      return cached;
    }
    const target = this.occlusions.claim(worldPosition, listener, nowMs);
    return this.occluder.resolve(this.scene, this.rooms.getMap(), listener, worldPosition, target);
  }

  /**
   * Returns the room character around the listener.
   *
   * @returns Listener room character (void before the first listener update).
   */
  getListenerRoomCharacter(): AudioRoomCharacter {
    if (!this.providers || !this.samplers.isListenerPlaced()) {
      return AUDIO_ROOM_CHARACTER_VOID;
    }
    return this.samplers.listener.getEstimate().character;
  }

  /**
   * Runs this frame's acoustic work inside the frame budget.
   *
   * @param frameDeltaMs Duration of the previous frame.
   * @param listenerPosition Listener world position, or null without a 3D view.
   */
  tick(frameDeltaMs: number, listenerPosition: THREE.Vector3 | null): void {
    const providers = this.providers;
    if (!providers) {
      return;
    }
    this.budget.begin(frameDeltaMs, providers.isEditingBusy?.() ?? false);
    if (!this.budget.hasTimeLeft()) {
      return;
    }
    const nowMs = this.clock();
    this.sceneRefreshIfDue(nowMs);
    if (listenerPosition) {
      this.samplers.updateListener(listenerPosition, nowMs);
    }
    this.traceActiveSamplers(this.samplers.collectActive(nowMs, this.activeSamplers));
    this.field.update(nowMs);
    if (listenerPosition) {
      this.rooms.work(this.budget, listenerPosition);
    }
  }

  /**
   * Returns the room grid (rooms and portals around the listener).
   *
   * @returns Room grid.
   */
  getRoomGrid(): AudioSpaceRoomGrid {
    return this.rooms;
  }

  /**
   * Returns how many acoustic field cells are kept.
   *
   * @returns Cell count.
   */
  getFieldCellCount(): number {
    return this.field.getCellCount();
  }

  /**
   * Returns the time the latest tick spent, as of its last budget check.
   *
   * @returns Milliseconds.
   */
  getLastTickUsedMs(): number {
    return this.budget.getUsedMs();
  }

  /**
   * Returns the selection-center fallback origin.
   *
   * @returns World-space selection center, or origin when unbound.
   */
  getProbeOrigin(): THREE.Vector3 {
    if (!this.providers) {
      return new THREE.Vector3(0, 0, 0);
    }
    return this.providers.getProbeOrigin().clone();
  }

  /**
   * Traces round-robin over the active probes until each did its share or the
   * budget runs out.
   *
   * @param active Probes to refine.
   */
  private traceActiveSamplers(active: readonly AudioSpaceSampler[]): void {
    for (let round = 0; round < AUDIO_SPACE_RAYS_PER_PROBE_PER_FRAME; round++) {
      for (let index = 0; index < active.length; index++) {
        if (!this.budget.hasTimeLeftWithin(PROBE_BUDGET_SHARE)) {
          return;
        }
        const sampler = active[index];
        if (sampler && round < sampler.getSamplesWanted(AUDIO_SPACE_RAYS_PER_PROBE_PER_FRAME)) {
          sampler.traceNext(this.scene);
        }
      }
    }
  }

  /**
   * Rebuilds the prepared mesh list when it is older than the refresh period.
   *
   * @param nowMs Current time.
   */
  private sceneRefreshIfDue(nowMs: number): void {
    if (
      !this.providers ||
      (this.sceneRefreshedAtMs !== null && nowMs - this.sceneRefreshedAtMs < AUDIO_SPACE_SCENE_REFRESH_MS)
    ) {
      return;
    }
    this.scene.prepare(this.providers.getSolidMeshes());
    this.rooms.refresh(this.providers.getSolidModels?.() ?? []);
    this.sceneRefreshedAtMs = nowMs;
    this.applySceneChanges(this.changes.update(this.scene));
  }

  /**
   * Sends world changes to the field and wakes the listener probe when a change
   * is near it.
   *
   * @param changes Changed world spheres.
   */
  private applySceneChanges(changes: readonly THREE.Sphere[]): void {
    if (changes.length === 0) {
      return;
    }
    this.field.applyChanges(changes);
    const listener = this.samplers.listener;
    if (changes.some((sphere) => sphere.distanceToPoint(listener.origin) <= AUDIO_SPACE_FIELD_CHANGE_MARGIN)) {
      listener.wake();
    }
  }

  /**
   * Tells whether a sound sits close to a listener probe that has samples.
   *
   * @param position Sound position.
   * @returns True when the listener estimate can stand in.
   */
  private isNearWarmListener(position: THREE.Vector3): boolean {
    const listener = this.samplers.listener;
    return (
      this.samplers.isListenerPlaced() &&
      listener.getSampleCount() >= AUDIO_SPACE_FIELD_PRIME_SAMPLE_COUNT &&
      listener.origin.distanceTo(position) <= PROBE_REUSE_RADIUS
    );
  }
}

/** Shared room probe used by every editor and play-mode sound. */
export const audioSpaceProbe = new AudioSpaceProbe();
