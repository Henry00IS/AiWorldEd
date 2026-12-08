import * as THREE from 'three';
import { AUDIO_OCCLUSION_OPEN_CUTOFF_HZ, type AudioSpatialOcclusion } from '@/audio/spatial/audio_occlusion_chain.js';
import { AUDIO_SPATIAL_REF_DISTANCE, AUDIO_SPATIAL_ROLLOFF } from '@/audio/spatial/audio_spatial_bus.js';
import type { AudioSpacePortal, AudioSpaceRoomMap } from '@/audio/space/grid/audio_space_room_map.js';
import {
  AudioSpacePortalPathfinder,
  type AudioSpacePortalRoute,
} from '@/audio/space/occlusion/audio_space_portal_path.js';
import { createAudioSpaceRayHit, type AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';

/** Where a sound seems to come from, and how dimmed and muffled it is. */
export interface AudioSpaceOcclusion extends AudioSpatialOcclusion {
  /** Point the panner plays from: the sound, or the opening it comes through. */
  apparentPosition: THREE.Vector3;
}

/** Walls up to this thick let a muffled part of the sound through (world units). */
const THIN_WALL = 0.6;

/** Leak gain through a wall of no thickness and through a thin wall's limit. */
const LEAK_GAIN_THIN = 0.35;
const LEAK_GAIN_LIMIT = 0.08;

/** Leak gain through thick walls. */
const LEAK_GAIN_THICK = 0.03;

/** Leak cutoff through a thin wall and through a thick one (hertz). */
const LEAK_CUTOFF_THIN_HZ = 900;
const LEAK_CUTOFF_THICK_HZ = 350;

/** Cutoff when only part of the sound is in sight (hertz). */
const PARTLY_HIDDEN_CUTOFF_HZ = 8000;

/** Gain when only part of the sound is in sight. */
const PARTLY_HIDDEN_GAIN = 0.85;

/** Gain and cutoff around an obstacle inside one room (hertz). */
const SAME_ROOM_GAIN = 0.75;
const SAME_ROOM_CUTOFF_HZ = 5000;

/** Cutoff loss per opening passed (ratio) and its floor (hertz). */
const PORTAL_CUTOFF_RATIO = 0.55;
const PORTAL_CUTOFF_FLOOR_HZ = 2500;

/** Opening area that passes sound fully, and the least share a tiny one passes. */
const FULL_OPENING_AREA = 2;
const MIN_OPENING_SHARE = 0.3;

/** Openings smaller than this get a confirming ray (square world units). */
const SMALL_OPENING_AREA = 1.5;

/** Gain kept when the confirming ray to a small opening is blocked. */
const BLOCKED_OPENING_SHARE = 0.5;

/** Gap left at ray ends so the end surfaces do not count (world units). */
const RAY_END_GAP = 0.05;

/** Vertical offset of the second sight ray (world units). */
const SECOND_SIGHT_OFFSET = 0.3;

/** One way the sound reaches the listener. */
interface OcclusionPath {
  energy: number;
  cutoffHz: number;
  position: THREE.Vector3;
}

/**
 * Decides how a sound reaches the listener: straight when in sight; otherwise
 * through the shortest chain of room openings, played from the opening nearest
 * the listener and dimmed by the extra path length and the opening sizes, mixed
 * with a muffled leak straight through thin walls.
 */
export class AudioSpaceOccluder {
  private readonly pathfinder = new AudioSpacePortalPathfinder();
  private readonly hit = createAudioSpaceRayHit();
  private readonly direction = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly leak: OcclusionPath = { energy: 0, cutoffHz: 0, position: new THREE.Vector3() };
  private readonly around: OcclusionPath = { energy: 0, cutoffHz: 0, position: new THREE.Vector3() };

  /**
   * Resolves the occlusion of a sound.
   *
   * @param scene Prepared ray scene.
   * @param rooms Room map, or null without rooms.
   * @param listener Listener position.
   * @param source Sound position.
   * @param target Receives the occlusion.
   * @returns The target.
   */
  resolve(
    scene: AudioSpaceRayScene,
    rooms: AudioSpaceRoomMap | null,
    listener: THREE.Vector3,
    source: THREE.Vector3,
    target: AudioSpaceOcclusion,
  ): AudioSpaceOcclusion {
    target.apparentPosition.copy(source);
    const sight = this.measureSight(scene, listener, source);
    if (sight > 0) {
      target.gain = sight >= 1 ? 1 : PARTLY_HIDDEN_GAIN;
      target.cutoffHz = sight >= 1 ? AUDIO_OCCLUSION_OPEN_CUTOFF_HZ : PARTLY_HIDDEN_CUTOFF_HZ;
      return target;
    }
    this.measureLeak(scene, listener, source);
    this.measureAround(scene, rooms, listener, source);
    return combinePaths(this.leak, this.around, target);
  }

  /**
   * Returns the share of two sight rays from the listener that reach the sound.
   *
   * @param scene Prepared ray scene.
   * @param listener Listener position.
   * @param source Sound position.
   * @returns 0, 0.5 or 1.
   */
  private measureSight(scene: AudioSpaceRayScene, listener: THREE.Vector3, source: THREE.Vector3): number {
    let clear = this.isClear(scene, listener, source) ? 1 : 0;
    this.target.copy(source).setY(source.y + SECOND_SIGHT_OFFSET);
    clear += this.isClear(scene, listener, this.target) ? 1 : 0;
    return clear / 2;
  }

  /**
   * Tells whether nothing blocks the segment between two points.
   *
   * @param scene Prepared ray scene.
   * @param from Start point.
   * @param to End point.
   * @returns True when clear.
   */
  private isClear(scene: AudioSpaceRayScene, from: THREE.Vector3, to: THREE.Vector3): boolean {
    this.direction.subVectors(to, from);
    const length = this.direction.length();
    return (
      length <= RAY_END_GAP ||
      !scene.traceNearest(from, this.direction.divideScalar(length), length - RAY_END_GAP, this.hit)
    );
  }

  /**
   * Measures the straight leak through whatever stands between, from how much
   * of the segment is inside walls.
   *
   * @param scene Prepared ray scene.
   * @param listener Listener position.
   * @param source Sound position.
   */
  private measureLeak(scene: AudioSpaceRayScene, listener: THREE.Vector3, source: THREE.Vector3): void {
    const length = listener.distanceTo(source);
    const thickness = Math.max(
      0,
      length - this.firstHit(scene, listener, source, length) - this.firstHit(scene, source, listener, length),
    );
    const thin = thickness <= THIN_WALL;
    const t = Math.min(1, thickness / THIN_WALL);
    const gain = thin ? LEAK_GAIN_THIN + (LEAK_GAIN_LIMIT - LEAK_GAIN_THIN) * t : LEAK_GAIN_THICK;
    this.leak.energy = gain * gain;
    this.leak.cutoffHz = thin
      ? LEAK_CUTOFF_THIN_HZ + (LEAK_CUTOFF_THICK_HZ - LEAK_CUTOFF_THIN_HZ) * t
      : LEAK_CUTOFF_THICK_HZ;
    this.leak.position.copy(source);
  }

  /**
   * Returns the distance to the first surface from one point toward another.
   *
   * @param scene Prepared ray scene.
   * @param from Start point.
   * @param to End point.
   * @param length Distance between them.
   * @returns Hit distance, or the full length when clear.
   */
  private firstHit(scene: AudioSpaceRayScene, from: THREE.Vector3, to: THREE.Vector3, length: number): number {
    if (length <= RAY_END_GAP) {
      return length;
    }
    this.direction.subVectors(to, from).divideScalar(length);
    return scene.traceNearest(from, this.direction, length, this.hit) ? this.hit.distance : length;
  }

  /**
   * Measures the way around: through openings between rooms, or around an
   * obstacle inside one room.
   *
   * @param scene Prepared ray scene.
   * @param rooms Room map, or null.
   * @param listener Listener position.
   * @param source Sound position.
   */
  private measureAround(
    scene: AudioSpaceRayScene,
    rooms: AudioSpaceRoomMap | null,
    listener: THREE.Vector3,
    source: THREE.Vector3,
  ): void {
    this.around.energy = 0;
    this.around.cutoffHz = AUDIO_OCCLUSION_OPEN_CUTOFF_HZ;
    this.around.position.copy(source);
    const sourceRoom = rooms ? rooms.roomAt(source) : 0;
    const listenerRoom = rooms ? rooms.roomAt(listener) : 0;
    if (!rooms || sourceRoom === 0 || listenerRoom === 0) {
      return;
    }
    if (sourceRoom === listenerRoom) {
      this.around.energy = SAME_ROOM_GAIN * SAME_ROOM_GAIN;
      this.around.cutoffHz = SAME_ROOM_CUTOFF_HZ;
      return;
    }
    const route = this.pathfinder.find(rooms, source, sourceRoom, listener, listenerRoom);
    if (route) {
      this.applyRoute(scene, route, listener);
    }
  }

  /**
   * Turns a portal route into the way-around path, played from the opening on
   * the listener's side.
   *
   * @param scene Prepared ray scene.
   * @param route Portal route.
   * @param listener Listener position.
   */
  private applyRoute(scene: AudioSpaceRayScene, route: AudioSpacePortalRoute, listener: THREE.Vector3): void {
    const last = route.portals[route.portals.length - 1];
    if (!last) {
      return;
    }
    const heardDistance = listener.distanceTo(last.center);
    let gain = falloff(route.length) / falloff(heardDistance);
    for (const portal of route.portals) {
      gain *= openingShare(portal);
    }
    if (last.area < SMALL_OPENING_AREA && !this.isClear(scene, listener, last.center)) {
      gain *= BLOCKED_OPENING_SHARE;
    }
    this.around.energy = gain * gain;
    this.around.cutoffHz = Math.max(
      PORTAL_CUTOFF_FLOOR_HZ,
      AUDIO_OCCLUSION_OPEN_CUTOFF_HZ * Math.pow(PORTAL_CUTOFF_RATIO, route.portals.length),
    );
    this.around.position.copy(last.center);
  }
}

/**
 * Creates an empty occlusion record (clear).
 *
 * @returns Occlusion.
 */
export function createAudioSpaceOcclusion(): AudioSpaceOcclusion {
  return { apparentPosition: new THREE.Vector3(), gain: 1, cutoffHz: AUDIO_OCCLUSION_OPEN_CUTOFF_HZ };
}

/**
 * Mixes the leak and the way around by energy: louder paths pull the apparent
 * position and the cutoff toward themselves.
 *
 * @param leak Straight leak.
 * @param around Way around.
 * @param target Receives the result.
 * @returns The target.
 */
function combinePaths(leak: OcclusionPath, around: OcclusionPath, target: AudioSpaceOcclusion): AudioSpaceOcclusion {
  const total = leak.energy + around.energy;
  const weight = total > 0 ? around.energy / total : 0;
  target.gain = Math.min(1, Math.sqrt(total));
  target.apparentPosition.lerpVectors(leak.position, around.position, weight);
  target.cutoffHz = Math.exp(Math.log(leak.cutoffHz) + (Math.log(around.cutoffHz) - Math.log(leak.cutoffHz)) * weight);
  return target;
}

/**
 * Returns the level of the spatial falloff at a distance.
 *
 * @param distance Distance from the source.
 * @returns Linear gain in (0, 1].
 */
function falloff(distance: number): number {
  const beyond = Math.max(0, distance - AUDIO_SPATIAL_REF_DISTANCE);
  return AUDIO_SPATIAL_REF_DISTANCE / (AUDIO_SPATIAL_REF_DISTANCE + AUDIO_SPATIAL_ROLLOFF * beyond);
}

/**
 * Returns the share of sound an opening passes, from its size.
 *
 * @param portal Opening.
 * @returns Share in [MIN_OPENING_SHARE, 1].
 */
function openingShare(portal: AudioSpacePortal): number {
  return Math.min(1, Math.max(MIN_OPENING_SHARE, Math.sqrt(portal.area / FULL_OPENING_AREA)));
}
