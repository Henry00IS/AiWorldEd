import * as THREE from 'three';
import type { Camera } from 'three';
import {
  resolveAudioRoomCharacter,
  resolveAudioRoomCharacterFromRayDistances,
  type AudioRoomCharacter,
} from '@/audio/space/audio_room_character.js';
import { AudioSpaceProbeCandidates } from '@/audio/space/audio_space_probe_candidates.js';

/** Providers for a cheap world-space audio room probe. */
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
   * Returns objects to ignore (e.g. the active selection being transformed).
   *
   * @returns Objects excluded from distance hits.
   */
  getIgnoredObjects?: () => readonly THREE.Object3D[];
}

/** Maximum ray length for room probes (world units). */
const PROBE_MAX_DISTANCE = 80;

/** World-axis fallback directions when no camera is available. */
const WORLD_PROBE_DIRECTIONS: readonly THREE.Vector3[] = Object.freeze([
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
]);

/**
 * Cheap room-size probe: six world-axis raycasts (+X/−X, +Y/−Y, +Z/−Z).
 * Opposite rays are summed into stable axis totals (hallway length does not
 * change when standing mid-corridor). Sphere-culls before triangle tests and
 * shares one world-sphere pass across the six rays.
 */
export class AudioSpaceProbe {
  private providers: AudioSpaceProbeProviders | null;
  private readonly raycaster: THREE.Raycaster;
  private readonly origin: THREE.Vector3;
  private readonly axisRayDistances: (number | null)[];
  private readonly candidates: AudioSpaceProbeCandidates;

  /** Creates an unbound probe. */
  constructor() {
    this.providers = null;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = PROBE_MAX_DISTANCE;
    this.origin = new THREE.Vector3();
    this.axisRayDistances = [null, null, null, null, null, null];
    this.candidates = new AudioSpaceProbeCandidates();
  }

  /**
   * Binds world/selection providers used when sampling room character.
   *
   * @param providers Probe origin and mesh providers, or null to unbind.
   */
  bind(providers: AudioSpaceProbeProviders | null): void {
    this.providers = providers;
  }

  /**
   * Samples six world-axis rays and returns a room character. Axis order is
   * always +X, −X, +Y, −Y, +Z, −Z so opposite free distances sum into stable
   * totals. Prefer {@link sampleRoomCharacterAt} with the 3D sound position.
   *
   * @param _camera Unused (kept for call-site compatibility).
   * @returns Room character (void when unbound or no solid hits).
   */
  sampleRoomCharacter(_camera: Camera | null = null): AudioRoomCharacter {
    return this.sampleRoomCharacterAt(this.getSelectionCenterOrigin());
  }

  /**
   * Samples six world-axis rays from an explicit origin (typically the same
   * closest-bounds point used for 3D sound placement).
   *
   * @param worldOrigin World-space ray origin.
   * @returns Room character (void when unbound or no solid hits).
   */
  sampleRoomCharacterAt(worldOrigin: THREE.Vector3): AudioRoomCharacter {
    if (!this.providers) {
      return resolveAudioRoomCharacter(null);
    }
    this.origin.copy(worldOrigin);
    this.collectWorldAxisRayDistances(this.providers);
    return resolveAudioRoomCharacterFromRayDistances(this.axisRayDistances);
  }

  /**
   * Returns the selection-center fallback origin (not the volumetric sound
   * point). Prefer the pose from {@link resolveBoundsClosestSoundPose} for
   * rays.
   *
   * @returns World-space selection center, or origin when unbound.
   */
  getProbeOrigin(): THREE.Vector3 {
    return this.getSelectionCenterOrigin();
  }

  /**
   * Reads the bound selection-center origin provider.
   *
   * @returns World-space origin copy.
   */
  private getSelectionCenterOrigin(): THREE.Vector3 {
    if (!this.providers) {
      return new THREE.Vector3(0, 0, 0);
    }
    return this.providers.getProbeOrigin().clone();
  }

  /**
   * Fills {@link axisRayDistances} with closest solid hits on world ±X/±Y/±Z
   * (null when that ray sees only void).
   *
   * @param providers Bound probe providers.
   */
  private collectWorldAxisRayDistances(providers: AudioSpaceProbeProviders): void {
    this.candidates.prepare(providers.getSolidMeshes(), providers.getIgnoredObjects?.() ?? []);
    for (let axisIndex = 0; axisIndex < WORLD_PROBE_DIRECTIONS.length; axisIndex++) {
      const direction = WORLD_PROBE_DIRECTIONS[axisIndex];
      this.axisRayDistances[axisIndex] = direction ? this.raycastNearestSolidDistance(direction) : null;
    }
  }

  /**
   * Raycasts one axis against the prepared solid meshes and returns the hit
   * distance.
   *
   * @param direction Unit ray direction.
   * @returns Closest hit distance, or null on void.
   */
  private raycastNearestSolidDistance(direction: THREE.Vector3): number | null {
    this.raycaster.set(this.origin, direction);
    const distance = this.candidates.nearestHitDistance(this.raycaster);
    if (distance === null || distance > PROBE_MAX_DISTANCE) {
      return null;
    }
    return distance;
  }
}

/** Shared room probe used before playing snap feedback. */
export const audioSpaceProbe = new AudioSpaceProbe();
