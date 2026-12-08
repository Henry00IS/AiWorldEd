import * as THREE from 'three';
import {
  AUDIO_SPACE_GRID_BRICK_CELL_COUNT,
  AUDIO_SPACE_GRID_BRICK_CELLS,
  AUDIO_SPACE_GRID_CELL_SIZE,
  type AudioSpaceGridLayout,
  type AudioSpaceGridShift,
  worldBrick,
} from '@/audio/space/grid/audio_space_grid_layout.js';
import type { AudioSpaceSolidSampler } from '@/audio/space/grid/audio_space_solid_sampler.js';

/** Cell state: not classified yet. */
export const AUDIO_SPACE_GRID_UNKNOWN = 0;

/** Cell state: air. */
export const AUDIO_SPACE_GRID_OPEN = 1;

/** Cell state: inside solid. */
export const AUDIO_SPACE_GRID_SOLID = 2;

/** Cell rows copied per work step while the window moves. */
const ROWS_SHIFTED_PER_STEP = 256;

/** Cells classified per work step. */
const CELLS_PER_STEP = 32;

/**
 * Sample points inside a cell as fractions of its edge: the centre and the
 * middle of three faces, so walls down to half a cell thick are caught.
 */
const CELL_SAMPLE_POINTS: readonly (readonly [number, number, number])[] = [
  [0.5, 0.5, 0.5],
  [0, 0.5, 0.5],
  [0.5, 0, 0.5],
  [0.5, 0.5, 0],
];

const scratchBox = new THREE.Box3();
const scratchPoint = new THREE.Vector3();
const scratchCenter = new THREE.Vector3();

/**
 * Sorts room grid cells into air and solid brick by brick, nearest to the
 * listener first, in small resumable steps. Changed regions mark only their
 * bricks pending again, and a revision counter tells when cells changed.
 */
export class AudioSpaceGridClassifier {
  private states: Uint8Array;
  private spare: Uint8Array;
  private readonly brickDone: Uint8Array;
  private readonly spareDone: Uint8Array;
  private readonly layout: AudioSpaceGridLayout;
  private brick = -1;
  private cursor = 0;
  private brickChanged = false;
  private revision = 0;
  private shiftRow = -1;
  private readonly shift: AudioSpaceGridShift = { x: 0, y: 0, z: 0 };

  /**
   * Creates a classifier with every brick pending.
   *
   * @param layout Window layout.
   */
  constructor(layout: AudioSpaceGridLayout) {
    this.layout = layout;
    this.states = new Uint8Array(layout.cellCount);
    this.spare = new Uint8Array(layout.cellCount);
    this.brickDone = new Uint8Array(layout.brickCount);
    this.spareDone = new Uint8Array(layout.brickCount);
  }

  /**
   * Returns the cell states.
   *
   * @returns States per cell index.
   */
  getStates(): Uint8Array {
    return this.states;
  }

  /**
   * Returns a number that grows whenever classified cells changed.
   *
   * @returns Revision.
   */
  getRevision(): number {
    return this.revision;
  }

  /**
   * Tells whether every brick is classified.
   *
   * @returns True when nothing is pending.
   */
  isComplete(): boolean {
    return this.shiftRow < 0 && this.brick < 0 && this.brickDone.indexOf(0) < 0;
  }

  /** Marks every brick pending. */
  markAllPending(): void {
    this.brickDone.fill(0);
    this.brick = -1;
  }

  /**
   * Marks the bricks overlapping a world box, grown by one cell, pending.
   *
   * @param box World bounds.
   */
  markBoxPending(box: THREE.Box3): void {
    const pad = AUDIO_SPACE_GRID_CELL_SIZE;
    for (let bz = worldBrick(box.min.z - pad); bz <= worldBrick(box.max.z + pad); bz++) {
      for (let by = worldBrick(box.min.y - pad); by <= worldBrick(box.max.y + pad); by++) {
        for (let bx = worldBrick(box.min.x - pad); bx <= worldBrick(box.max.x + pad); bx++) {
          this.markBrickPending(this.layout.brickIndexOfWorldBrick(bx, by, bz));
        }
      }
    }
  }

  /**
   * Keeps the classified cells of bricks still inside the window after it
   * moved, and marks the rest pending. The cells are copied over the next few
   * steps.
   *
   * @param shift Brick offset of the move.
   */
  applyShift(shift: AudioSpaceGridShift): void {
    if (this.shiftRow < 0) {
      this.spare.fill(AUDIO_SPACE_GRID_UNKNOWN);
      this.shiftDoneFlags(shift);
      this.shift.x = shift.x;
      this.shift.y = shift.y;
      this.shift.z = shift.z;
      this.shiftRow = 0;
      this.brick = -1;
      return;
    }
    this.markAllPending();
  }

  /**
   * Classifies the next few cells.
   *
   * @param sampler Solid sampler.
   * @param focus Listener position, to classify nearby bricks first.
   * @returns True when work was done, false when everything is classified.
   */
  step(sampler: AudioSpaceSolidSampler, focus: THREE.Vector3): boolean {
    if (this.shiftRow >= 0) {
      this.copyShiftedRows();
      return true;
    }
    if (this.brick < 0 && !this.beginNearestBrick(sampler, focus)) {
      return false;
    }
    const uniform = sampler.getUniformSolid();
    const end =
      uniform === null
        ? Math.min(this.cursor + CELLS_PER_STEP, AUDIO_SPACE_GRID_BRICK_CELL_COUNT)
        : AUDIO_SPACE_GRID_BRICK_CELL_COUNT;
    for (; this.cursor < end; this.cursor++) {
      const index = this.layout.cellIndexInBrick(this.brick, this.cursor);
      this.writeState(index, uniform ?? this.isCellSolid(sampler, index));
    }
    if (this.cursor >= AUDIO_SPACE_GRID_BRICK_CELL_COUNT) {
      this.finishBrick();
    }
    return true;
  }

  /**
   * Picks the pending brick nearest the focus and prepares its region.
   *
   * @param sampler Solid sampler.
   * @param focus Listener position.
   * @returns False when no brick is pending.
   */
  private beginNearestBrick(sampler: AudioSpaceSolidSampler, focus: THREE.Vector3): boolean {
    let best = -1;
    let bestDistance = 0;
    for (let brick = 0; brick < this.layout.brickCount; brick++) {
      if (this.brickDone[brick] === 0) {
        const distance = this.layout.readBrickBox(brick, scratchBox).getCenter(scratchCenter).distanceToSquared(focus);
        if (best < 0 || distance < bestDistance) {
          best = brick;
          bestDistance = distance;
        }
      }
    }
    if (best >= 0) {
      this.brick = best;
      this.cursor = 0;
      this.brickChanged = false;
      sampler.beginRegion(this.layout.readBrickBox(best, scratchBox));
    }
    return best >= 0;
  }

  /**
   * Tests a cell's sample points.
   *
   * @param sampler Solid sampler.
   * @param index Cell index.
   * @returns True when any sample point is solid.
   */
  private isCellSolid(sampler: AudioSpaceSolidSampler, index: number): boolean {
    for (const [fx, fy, fz] of CELL_SAMPLE_POINTS) {
      if (sampler.isSolidAt(this.layout.readCellPoint(index, fx, fy, fz, scratchPoint))) {
        return true;
      }
    }
    return false;
  }

  /**
   * Stores a cell state, noting a change.
   *
   * @param index Cell index.
   * @param solid Whether the cell is solid.
   */
  private writeState(index: number, solid: boolean): void {
    const state = solid ? AUDIO_SPACE_GRID_SOLID : AUDIO_SPACE_GRID_OPEN;
    if (this.states[index] !== state) {
      this.states[index] = state;
      this.brickChanged = true;
    }
  }

  /** Completes the current brick. */
  private finishBrick(): void {
    this.brickDone[this.brick] = 1;
    this.brick = -1;
    if (this.brickChanged) {
      this.revision++;
    }
  }

  /**
   * Marks one brick pending, restarting it when it is the one in progress.
   *
   * @param brick Brick index, or -1 outside the window.
   */
  private markBrickPending(brick: number): void {
    if (brick < 0) {
      return;
    }
    this.brickDone[brick] = 0;
    if (brick === this.brick) {
      this.brick = -1;
    }
  }

  /** Copies the next rows of a window move, swapping buffers after the last. */
  private copyShiftedRows(): void {
    const layout = this.layout;
    const rows = layout.sizeY * layout.sizeZ;
    const end = Math.min(rows, this.shiftRow + ROWS_SHIFTED_PER_STEP);
    for (; this.shiftRow < end; this.shiftRow++) {
      this.copyRow(this.shiftRow % layout.sizeY, Math.floor(this.shiftRow / layout.sizeY), this.shift);
    }
    if (this.shiftRow < rows) {
      return;
    }
    const swap = this.states;
    this.states = this.spare;
    this.spare = swap;
    this.shiftRow = -1;
    this.revision++;
  }

  /**
   * Copies the overlapping part of one cell row from its old place.
   *
   * @param y New row y.
   * @param z New row z.
   * @param shift Brick offset of the move.
   */
  private copyRow(y: number, z: number, shift: AudioSpaceGridShift): void {
    const layout = this.layout;
    const n = AUDIO_SPACE_GRID_BRICK_CELLS;
    const oldY = y + shift.y * n;
    const oldZ = z + shift.z * n;
    if (oldY < 0 || oldZ < 0 || oldY >= layout.sizeY || oldZ >= layout.sizeZ) {
      return;
    }
    const fromX = Math.max(0, -shift.x * n);
    const toX = Math.min(layout.sizeX, layout.sizeX - shift.x * n);
    if (toX <= fromX) {
      return;
    }
    const source = layout.cellIndex(fromX + shift.x * n, oldY, oldZ);
    this.spare.set(this.states.subarray(source, source + toX - fromX), layout.cellIndex(fromX, y, z));
  }

  /**
   * Moves the per-brick done flags with the window.
   *
   * @param shift Brick offset of the move.
   */
  private shiftDoneFlags(shift: AudioSpaceGridShift): void {
    const layout = this.layout;
    const done = this.spareDone;
    done.set(this.brickDone);
    for (let brick = 0; brick < layout.brickCount; brick++) {
      const bx = (brick % layout.bricksX) + shift.x;
      const by = (Math.floor(brick / layout.bricksX) % layout.bricksY) + shift.y;
      const bz = Math.floor(brick / (layout.bricksX * layout.bricksY)) + shift.z;
      const inside = bx >= 0 && by >= 0 && bz >= 0 && bx < layout.bricksX && by < layout.bricksY && bz < layout.bricksZ;
      this.brickDone[brick] = inside ? (done[bx + layout.bricksX * (by + layout.bricksY * bz)] ?? 0) : 0;
    }
  }
}
