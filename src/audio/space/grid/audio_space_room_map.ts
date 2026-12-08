import * as THREE from 'three';
import { AUDIO_SPACE_GRID_CELL_SIZE, AudioSpaceGridLayout } from '@/audio/space/grid/audio_space_grid_layout.js';

/** One room found in the grid. */
export interface AudioSpaceRoom {
  /** Room id (1-based). */
  id: number;
  /** Air volume (cubic world units). */
  volume: number;
  /** True when the room does not reach the window border, so it is closed. */
  enclosed: boolean;
}

/** An opening between two rooms. */
export interface AudioSpacePortal {
  roomA: number;
  roomB: number;
  /** Middle of the opening in world space. */
  center: THREE.Vector3;
  /** Opening size (square world units). */
  area: number;
}

/**
 * Finished room segmentation of the grid window: a room id per cell, the rooms,
 * and the portals between them.
 */
export class AudioSpaceRoomMap {
  readonly layout = new AudioSpaceGridLayout();
  readonly labels: Uint16Array;
  rooms: AudioSpaceRoom[] = [];
  portals: AudioSpacePortal[] = [];

  /**
   * Creates an empty map.
   *
   * @param cellCount Cells in the window.
   */
  constructor(cellCount: number) {
    this.labels = new Uint16Array(cellCount);
  }

  /**
   * Returns the room holding a world point.
   *
   * @param point World point.
   * @returns Room id, or 0 outside the window or inside solid.
   */
  roomAt(point: THREE.Vector3): number {
    const index = this.layout.indexOfWorld(point);
    return index < 0 ? 0 : (this.labels[index] ?? 0);
  }

  /**
   * Returns a room by id.
   *
   * @param id Room id.
   * @returns Room, or null for 0 or an unknown id.
   */
  getRoom(id: number): AudioSpaceRoom | null {
    return this.rooms[id - 1] ?? null;
  }

  /**
   * Returns the portals touching a room.
   *
   * @param id Room id.
   * @returns Portals.
   */
  portalsOf(id: number): AudioSpacePortal[] {
    return this.portals.filter((portal) => portal.roomA === id || portal.roomB === id);
  }
}

/**
 * Converts a cell count to a volume.
 *
 * @param cells Cell count.
 * @returns Cubic world units.
 */
export function gridCellsToVolume(cells: number): number {
  return cells * AUDIO_SPACE_GRID_CELL_SIZE * AUDIO_SPACE_GRID_CELL_SIZE * AUDIO_SPACE_GRID_CELL_SIZE;
}

/**
 * Converts a cell count to an area.
 *
 * @param cells Cell count.
 * @returns Square world units.
 */
export function gridCellsToArea(cells: number): number {
  return cells * AUDIO_SPACE_GRID_CELL_SIZE * AUDIO_SPACE_GRID_CELL_SIZE;
}
