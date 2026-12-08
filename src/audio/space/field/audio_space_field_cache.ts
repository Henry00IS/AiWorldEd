import * as THREE from 'three';
import { AudioSpaceFieldCell } from '@/audio/space/field/audio_space_field_cell.js';

/** Edge length of one acoustic field cell (world units). */
export const AUDIO_SPACE_FIELD_CELL_SIZE = 2;

/** Most cells kept; the least recently heard cell is freed beyond this. */
export const AUDIO_SPACE_FIELD_CELL_MAXIMUM = 4096;

/** A cell not heard for this long is freed by the gradual sweep (milliseconds). */
export const AUDIO_SPACE_FIELD_IDLE_FREE_MS = 60000;

/** Cells the gradual sweep looks at per frame. */
export const AUDIO_SPACE_FIELD_SWEEP_PER_FRAME = 32;

/** Distance around a changed object within which cells go stale (world units). */
export const AUDIO_SPACE_FIELD_CHANGE_MARGIN = 4;

/**
 * Cell coordinate offset and span used to pack three coordinates into one
 * number.
 */
const KEY_OFFSET = 65536;
const KEY_SPAN = 131072;

/**
 * Sparse cache of acoustic field cells keyed by their grid coordinates. It
 * marks only cells near a world change stale, keeps at most a fixed number of
 * cells by freeing the least recently heard, and slowly frees cells nobody has
 * heard for a while, so the field of a deleted building is reclaimed bit by
 * bit.
 */
export class AudioSpaceFieldCache {
  private readonly cells = new Map<number, AudioSpaceFieldCell>();
  private sweepCursor: IterableIterator<AudioSpaceFieldCell> | null = null;

  /**
   * Returns the cell holding a point, creating it when missing.
   *
   * @param position World point.
   * @param onFree Called for a cell freed to make room.
   * @returns Cell.
   */
  cellAt(position: THREE.Vector3, onFree: (cell: AudioSpaceFieldCell) => void): AudioSpaceFieldCell {
    const key = packFieldCellKey(position);
    const known = this.cells.get(key);
    if (known) {
      return known;
    }
    if (this.cells.size >= AUDIO_SPACE_FIELD_CELL_MAXIMUM) {
      this.freeLeastRecentlyHeard(onFree);
    }
    const cell = new AudioSpaceFieldCell(key);
    this.cells.set(key, cell);
    return cell;
  }

  /**
   * Writes the fixed center point of the cell holding a point.
   *
   * @param position World point.
   * @param target Receives the cell center.
   * @returns The target.
   */
  readCellCenter(position: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    const size = AUDIO_SPACE_FIELD_CELL_SIZE;
    return target.set(
      (Math.floor(position.x / size) + 0.5) * size,
      (Math.floor(position.y / size) + 0.5) * size,
      (Math.floor(position.z / size) + 0.5) * size,
    );
  }

  /**
   * Marks cells whose probe point lies near a changed world sphere stale.
   *
   * @param sphere Changed world sphere.
   * @param onStale Called for each cell that went stale.
   */
  markStaleNear(sphere: THREE.Sphere, onStale: (cell: AudioSpaceFieldCell) => void): void {
    const reach = sphere.radius + AUDIO_SPACE_FIELD_CHANGE_MARGIN;
    for (const cell of this.cells.values()) {
      if (cell.origin.distanceToSquared(sphere.center) <= reach * reach) {
        cell.stale = true;
        onStale(cell);
      }
    }
  }

  /**
   * Marks every cell stale, for a change too large to track object by object.
   *
   * @param onStale Called for each cell.
   */
  markAllStale(onStale: (cell: AudioSpaceFieldCell) => void): void {
    for (const cell of this.cells.values()) {
      cell.stale = true;
      onStale(cell);
    }
  }

  /**
   * Looks at a few cells and frees those nobody heard for a long time.
   *
   * @param nowMs Current time.
   * @param onFree Called for each freed cell.
   */
  sweep(nowMs: number, onFree: (cell: AudioSpaceFieldCell) => void): void {
    for (let visit = 0; visit < AUDIO_SPACE_FIELD_SWEEP_PER_FRAME && this.cells.size > 0; visit++) {
      const cell = this.nextSweepCell();
      if (cell && nowMs - cell.lastHeardMs > AUDIO_SPACE_FIELD_IDLE_FREE_MS) {
        this.free(cell, onFree);
      }
    }
  }

  /**
   * Returns how many cells are kept.
   *
   * @returns Cell count.
   */
  getCellCount(): number {
    return this.cells.size;
  }

  /** Frees every cell. */
  clear(): void {
    this.cells.clear();
    this.sweepCursor = null;
  }

  /**
   * Returns the next cell of the gradual sweep, wrapping around.
   *
   * @returns Cell, or null when the cache is empty.
   */
  private nextSweepCell(): AudioSpaceFieldCell | null {
    let next = this.sweepCursor?.next();
    if (!next || next.done) {
      this.sweepCursor = this.cells.values();
      next = this.sweepCursor.next();
    }
    return next.done ? null : next.value;
  }

  /**
   * Frees the least recently heard cell.
   *
   * @param onFree Called for the freed cell.
   */
  private freeLeastRecentlyHeard(onFree: (cell: AudioSpaceFieldCell) => void): void {
    let oldest: AudioSpaceFieldCell | null = null;
    for (const cell of this.cells.values()) {
      if (!oldest || cell.lastHeardMs < oldest.lastHeardMs) {
        oldest = cell;
      }
    }
    if (oldest) {
      this.free(oldest, onFree);
    }
  }

  /**
   * Removes one cell.
   *
   * @param cell Cell to free.
   * @param onFree Called for the freed cell.
   */
  private free(cell: AudioSpaceFieldCell, onFree: (cell: AudioSpaceFieldCell) => void): void {
    this.cells.delete(cell.key);
    onFree(cell);
  }
}

/**
 * Packs the grid coordinates of the cell holding a point into one number.
 *
 * @param position World point.
 * @returns Cell key.
 */
export function packFieldCellKey(position: THREE.Vector3): number {
  const size = AUDIO_SPACE_FIELD_CELL_SIZE;
  const x = packAxis(position.x / size);
  const y = packAxis(position.y / size);
  const z = packAxis(position.z / size);
  return (x * KEY_SPAN + y) * KEY_SPAN + z;
}

/**
 * Converts one scaled coordinate to a bounded, non-negative cell index.
 *
 * @param scaled Coordinate divided by the cell size.
 * @returns Index in [0, KEY_SPAN).
 */
function packAxis(scaled: number): number {
  const index = Number.isFinite(scaled) ? Math.floor(scaled) + KEY_OFFSET : KEY_OFFSET;
  return THREE.MathUtils.clamp(index, 0, KEY_SPAN - 1);
}
