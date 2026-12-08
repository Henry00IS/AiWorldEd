import * as THREE from 'three';
import { AUDIO_ROOM_CHARACTER_VOID, type AudioRoomCharacter } from '@/audio/space/audio_room_character.js';
import { AudioSpaceFrameBudget, type AudioSpaceClock } from '@/audio/space/budget/audio_space_frame_budget.js';
import { AudioSpaceRayScene, createAudioSpaceRayHit } from '@/audio/space/ray/audio_space_ray_scene.js';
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

/** Samples a new probe traces at once before its first estimate. */
export const AUDIO_SPACE_PRIME_SAMPLE_COUNT = 8;

/** Rays one probe may trace per frame (a full cycle in about 16 frames). */
export const AUDIO_SPACE_RAYS_PER_PROBE_PER_FRAME = 8;

/** A sound within this distance of a probe uses that probe (world units). */
const PROBE_REUSE_RADIUS = 2.5;

/** A reused source probe follows the sound once it is this far (world units). */
const PROBE_FOLLOW_DISTANCE = 0.75;

/** Source probes sit at least this high above a floor (world units). */
const SOURCE_PROBE_LIFT_HEIGHT = 1;

/** Gap kept below a ceiling when lifting a source probe (world units). */
const SOURCE_PROBE_CEILING_GAP = 0.1;

/**
 * Height above a sound at which lift rays start, so a sound resting on a floor
 * does not hit it at zero (world units).
 */
const SOURCE_PROBE_SURFACE_OFFSET = 0.05;

/** Up and down directions for lifting source probes. */
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);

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
  private readonly liftHit = createAudioSpaceRayHit();
  private readonly liftedOrigin = new THREE.Vector3();
  private readonly unboundSampler = new AudioSpaceSampler();
  private readonly listenerShare = new AudioSpaceListenerShare();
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
    this.samplers.clear();
    this.sceneRefreshedAtMs = null;
  }

  /**
   * Returns the room character around a sound position. Reuses a nearby probe
   * when it has samples; otherwise starts one and traces a few rays at once.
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
    const sampler = this.sourceSamplerFor(worldPosition, nowMs);
    this.primeSampler(sampler);
    return sampler.getEstimate();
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
    return this.listenerShare.resolve(this.scene, this.samplers.listener.origin, worldPosition);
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
        if (!this.budget.hasTimeLeft()) {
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
    this.sceneRefreshedAtMs = nowMs;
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
      listener.getSampleCount() >= AUDIO_SPACE_PRIME_SAMPLE_COUNT &&
      listener.origin.distanceTo(position) <= PROBE_REUSE_RADIUS
    );
  }

  /**
   * Finds or starts the source probe for a sound and marks it heard.
   *
   * @param position Sound position.
   * @param nowMs Current time.
   * @returns Source probe.
   */
  private sourceSamplerFor(position: THREE.Vector3, nowMs: number): AudioSpaceSampler {
    const existing = this.samplers.findNearestSource(position, PROBE_REUSE_RADIUS);
    if (!existing) {
      return this.samplers.acquireSource(this.resolveLiftedOrigin(position), nowMs);
    }
    if (existing.origin.distanceTo(position) > PROBE_FOLLOW_DISTANCE) {
      existing.moveTo(this.resolveLiftedOrigin(position));
    }
    existing.touch(nowMs);
    return existing;
  }

  /**
   * Traces a new probe up to its first estimate.
   *
   * @param sampler Probe to prime.
   */
  private primeSampler(sampler: AudioSpaceSampler): void {
    for (let ray = sampler.getSampleCount(); ray < AUDIO_SPACE_PRIME_SAMPLE_COUNT; ray++) {
      sampler.traceNext(this.scene);
    }
  }

  /**
   * Raises a sound position that sits on a floor (such as a foot) so its probe
   * hears the room rather than the floor, staying below any ceiling.
   *
   * @param position Sound position.
   * @returns Lifted origin (shared scratch, copy before keeping).
   */
  private resolveLiftedOrigin(position: THREE.Vector3): THREE.Vector3 {
    this.liftedOrigin.copy(position);
    this.liftedOrigin.y += SOURCE_PROBE_SURFACE_OFFSET;
    if (!this.scene.traceNearest(this.liftedOrigin, DOWN, SOURCE_PROBE_LIFT_HEIGHT, this.liftHit)) {
      return this.liftedOrigin.copy(position);
    }
    let lift = SOURCE_PROBE_LIFT_HEIGHT - this.liftHit.distance;
    if (this.scene.traceNearest(this.liftedOrigin, UP, lift + SOURCE_PROBE_CEILING_GAP, this.liftHit)) {
      lift = Math.max(0, this.liftHit.distance - SOURCE_PROBE_CEILING_GAP);
    }
    this.liftedOrigin.y += lift;
    return this.liftedOrigin;
  }
}

/** Shared room probe used by every editor and play-mode sound. */
export const audioSpaceProbe = new AudioSpaceProbe();
