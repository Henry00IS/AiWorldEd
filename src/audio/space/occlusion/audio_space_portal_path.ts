import * as THREE from 'three';
import type { AudioSpacePortal, AudioSpaceRoomMap } from '@/audio/space/grid/audio_space_room_map.js';

/** Paths longer than this are treated as unheard (world units). */
export const AUDIO_SPACE_PORTAL_PATH_MAXIMUM = 80;

/** Distance marking a portal not reached yet. */
const UNREACHED = AUDIO_SPACE_PORTAL_PATH_MAXIMUM * 1000;

/** Shortest way from a sound to the listener through room openings. */
export interface AudioSpacePortalRoute {
  /** Total walking length from the sound through every opening to the listener. */
  length: number;
  /** Openings passed, from the sound's side to the listener's side. */
  portals: AudioSpacePortal[];
}

/**
 * Finds the shortest path from a sound's room to the listener's room through
 * the portals between rooms (Dijkstra over portal centres), reusing its buffers
 * between calls.
 */
export class AudioSpacePortalPathfinder {
  private distance = new Float64Array(0);
  private previous = new Int32Array(0);
  private done = new Uint8Array(0);
  private count = 0;

  /**
   * Finds the shortest portal route.
   *
   * @param map Room map.
   * @param source Sound position.
   * @param sourceRoom Room of the sound.
   * @param listener Listener position.
   * @param listenerRoom Room of the listener.
   * @returns Route, or null when no route within the maximum length exists.
   */
  find(
    map: AudioSpaceRoomMap,
    source: THREE.Vector3,
    sourceRoom: number,
    listener: THREE.Vector3,
    listenerRoom: number,
  ): AudioSpacePortalRoute | null {
    const portals = map.portals;
    this.reset(portals, source, sourceRoom);
    let best = -1;
    let bestLength = AUDIO_SPACE_PORTAL_PATH_MAXIMUM;
    for (
      let next = this.pickNearest();
      next >= 0 && (this.distance[next] ?? UNREACHED) < bestLength;
      next = this.pickNearest()
    ) {
      const portal = portals[next];
      const total =
        portal && touchesRoom(portal, listenerRoom)
          ? (this.distance[next] ?? UNREACHED) + portal.center.distanceTo(listener)
          : UNREACHED;
      if (total < bestLength) {
        best = next;
        bestLength = total;
      }
      this.relax(portals, next);
    }
    return best < 0 ? null : { length: bestLength, portals: this.trace(portals, best) };
  }

  /**
   * Sizes the buffers and seeds the portals of the sound's room.
   *
   * @param portals Portals.
   * @param source Sound position.
   * @param sourceRoom Room of the sound.
   */
  private reset(portals: readonly AudioSpacePortal[], source: THREE.Vector3, sourceRoom: number): void {
    if (this.distance.length < portals.length) {
      this.distance = new Float64Array(portals.length);
      this.previous = new Int32Array(portals.length);
      this.done = new Uint8Array(portals.length);
    }
    this.count = portals.length;
    for (let index = 0; index < portals.length; index++) {
      const portal = portals[index];
      this.distance[index] = portal && touchesRoom(portal, sourceRoom) ? portal.center.distanceTo(source) : UNREACHED;
      this.previous[index] = -1;
      this.done[index] = 0;
    }
  }

  /**
   * Returns the nearest unsettled reached portal and settles it.
   *
   * @returns Portal index, or -1 when none is left.
   */
  private pickNearest(): number {
    let best = -1;
    for (let index = 0; index < this.count; index++) {
      const distance = this.distance[index] ?? UNREACHED;
      if (
        this.done[index] === 0 &&
        distance < UNREACHED &&
        (best < 0 || distance < (this.distance[best] ?? UNREACHED))
      ) {
        best = index;
      }
    }
    if (best >= 0) {
      this.done[best] = 1;
    }
    return best;
  }

  /**
   * Updates the portals that share a room with a settled portal.
   *
   * @param portals Portals.
   * @param from Settled portal index.
   */
  private relax(portals: readonly AudioSpacePortal[], from: number): void {
    const origin = portals[from];
    if (!origin) {
      return;
    }
    for (let index = 0; index < portals.length; index++) {
      const portal = portals[index];
      if (!portal || this.done[index] === 1 || !sharesRoom(origin, portal)) {
        continue;
      }
      const distance = (this.distance[from] ?? UNREACHED) + origin.center.distanceTo(portal.center);
      if (distance < (this.distance[index] ?? UNREACHED)) {
        this.distance[index] = distance;
        this.previous[index] = from;
      }
    }
  }

  /**
   * Walks back from the last portal to list the route in order.
   *
   * @param portals Portals.
   * @param last Portal on the listener's side.
   * @returns Portals from the sound's side to the listener's side.
   */
  private trace(portals: readonly AudioSpacePortal[], last: number): AudioSpacePortal[] {
    const route: AudioSpacePortal[] = [];
    for (let index = last; index >= 0 && route.length <= portals.length; index = this.previous[index] ?? -1) {
      const portal = portals[index];
      if (portal) {
        route.unshift(portal);
      }
    }
    return route;
  }
}

/**
 * Tells whether a portal opens into a room.
 *
 * @param portal Portal.
 * @param room Room id.
 * @returns True when the portal touches the room.
 */
function touchesRoom(portal: AudioSpacePortal, room: number): boolean {
  return portal.roomA === room || portal.roomB === room;
}

/**
 * Tells whether two portals open into a common room.
 *
 * @param a First portal.
 * @param b Second portal.
 * @returns True when they share a room.
 */
function sharesRoom(a: AudioSpacePortal, b: AudioSpacePortal): boolean {
  return touchesRoom(b, a.roomA) || touchesRoom(b, a.roomB);
}
