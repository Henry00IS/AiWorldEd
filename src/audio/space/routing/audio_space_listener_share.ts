import * as THREE from 'three';
import type { AudioSpaceRoomMap } from '@/audio/space/grid/audio_space_room_map.js';
import { createAudioSpaceRayHit, type AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';

/** Listener share of a sound the listener cannot see at all (another room). */
export const AUDIO_SPACE_HIDDEN_LISTENER_SHARE = 0.2;

/** Listener share of a far sound in plain sight. */
export const AUDIO_SPACE_VISIBLE_LISTENER_SHARE = 0.5;

/** Distance up to which a sound shares the listener's room fully (world units). */
const FULL_SHARE_DISTANCE = 2.5;

/** Distance from which only sight decides the share (world units). */
const SIGHT_SHARE_DISTANCE = 6;

/**
 * Gap left before the sound so its own surface does not block sight (world
 * units).
 */
const SIGHT_END_GAP = 0.05;

/**
 * Fixed offsets of the sight targets around the sound, so a thin post does not
 * decide alone.
 */
const SIGHT_TARGET_OFFSETS: readonly THREE.Vector3[] = [
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0, 0.3, 0),
  new THREE.Vector3(0.25, -0.15, 0.25),
];

/**
 * Decides how much of a sound's reverb rings in the listener's room rather than
 * the sound's own room: fully when the sound is right by the listener or in the
 * same closed room, half when it is in plain sight, and a small share when
 * walls hide it.
 */
export class AudioSpaceListenerShare {
  private readonly target = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly hit = createAudioSpaceRayHit();

  /**
   * Resolves the listener share of a sound.
   *
   * @param scene Prepared ray scene.
   * @param listener Listener position.
   * @param source Sound position.
   * @param rooms Latest room map, or null without rooms.
   * @returns Share in [0, 1].
   */
  resolve(
    scene: AudioSpaceRayScene,
    listener: THREE.Vector3,
    source: THREE.Vector3,
    rooms: AudioSpaceRoomMap | null = null,
  ): number {
    const distance = listener.distanceTo(source);
    const nearness = 1 - THREE.MathUtils.smoothstep(distance, FULL_SHARE_DISTANCE, SIGHT_SHARE_DISTANCE);
    if (nearness >= 1 || isSameClosedRoom(rooms, listener, source)) {
      return 1;
    }
    const sight = this.measureSight(scene, listener, source);
    const sightShare =
      AUDIO_SPACE_HIDDEN_LISTENER_SHARE +
      (AUDIO_SPACE_VISIBLE_LISTENER_SHARE - AUDIO_SPACE_HIDDEN_LISTENER_SHARE) * sight;
    return sightShare + (1 - sightShare) * nearness;
  }

  /**
   * Returns the fraction of sight rays from the listener that reach the sound.
   *
   * @param scene Prepared ray scene.
   * @param listener Listener position.
   * @param source Sound position.
   * @returns Clear fraction in [0, 1].
   */
  private measureSight(scene: AudioSpaceRayScene, listener: THREE.Vector3, source: THREE.Vector3): number {
    let clear = 0;
    for (const offset of SIGHT_TARGET_OFFSETS) {
      this.target.copy(source).add(offset);
      this.direction.subVectors(this.target, listener);
      const length = this.direction.length();
      if (
        length <= SIGHT_END_GAP ||
        !scene.traceNearest(listener, this.direction.divideScalar(length), length - SIGHT_END_GAP, this.hit)
      ) {
        clear++;
      }
    }
    return clear / SIGHT_TARGET_OFFSETS.length;
  }
}

/**
 * Tells whether two points lie in the same closed room of the room map.
 *
 * @param rooms Room map, or null.
 * @param listener Listener position.
 * @param source Sound position.
 * @returns True when both share one enclosed room.
 */
function isSameClosedRoom(rooms: AudioSpaceRoomMap | null, listener: THREE.Vector3, source: THREE.Vector3): boolean {
  if (!rooms) {
    return false;
  }
  const room = rooms.roomAt(listener);
  return room !== 0 && room === rooms.roomAt(source) && rooms.getRoom(room)?.enclosed === true;
}
