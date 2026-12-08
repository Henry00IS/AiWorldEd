import * as THREE from 'three';

/** Edge length of one room grid cell (world units). */
export const AUDIO_SPACE_GRID_CELL_SIZE = 0.5;

/** Cells along each edge of one grid brick. */
export const AUDIO_SPACE_GRID_BRICK_CELLS = 8;

/** Cells in one brick. */
export const AUDIO_SPACE_GRID_BRICK_CELL_COUNT =
  AUDIO_SPACE_GRID_BRICK_CELLS * AUDIO_SPACE_GRID_BRICK_CELLS * AUDIO_SPACE_GRID_BRICK_CELLS;

/** Bricks across the window on the horizontal axes. */
const BRICKS_ACROSS = 10;

/** Bricks across the window vertically. */
const BRICKS_TALL = 5;

/** Bricks kept below the focus brick when the window is placed. */
const BRICKS_BELOW_FOCUS = 2;

/** The window moves once the focus is this many bricks off its centre. */
const RECENTER_BRICKS = 2;

/** Brick offset of a window move. */
export interface AudioSpaceGridShift {
  x: number;
  y: number;
  z: number;
}

/**
 * Index math for the dense room grid window: a fixed block of bricks of small
 * cells placed around the listener in world cell coordinates, so cell indices
 * and positions convert without allocation.
 */
export class AudioSpaceGridLayout {
  readonly bricksX = BRICKS_ACROSS;
  readonly bricksY = BRICKS_TALL;
  readonly bricksZ = BRICKS_ACROSS;
  readonly sizeX = BRICKS_ACROSS * AUDIO_SPACE_GRID_BRICK_CELLS;
  readonly sizeY = BRICKS_TALL * AUDIO_SPACE_GRID_BRICK_CELLS;
  readonly sizeZ = BRICKS_ACROSS * AUDIO_SPACE_GRID_BRICK_CELLS;
  readonly cellCount = this.sizeX * this.sizeY * this.sizeZ;
  readonly brickCount = this.bricksX * this.bricksY * this.bricksZ;
  /** World brick coordinates of the window's lowest brick. */
  readonly originBrick = { x: 0, y: 0, z: 0 };

  /**
   * Copies the placement of another layout.
   *
   * @param other Source layout.
   */
  copyFrom(other: AudioSpaceGridLayout): void {
    this.originBrick.x = other.originBrick.x;
    this.originBrick.y = other.originBrick.y;
    this.originBrick.z = other.originBrick.z;
  }

  /**
   * Places the window around a focus point.
   *
   * @param focus World point.
   */
  placeAround(focus: THREE.Vector3): void {
    this.originBrick.x = worldBrick(focus.x) - this.bricksX / 2;
    this.originBrick.y = worldBrick(focus.y) - BRICKS_BELOW_FOCUS;
    this.originBrick.z = worldBrick(focus.z) - this.bricksZ / 2;
  }

  /**
   * Moves the window when the focus drifted far from its centre.
   *
   * @param focus World point.
   * @param shift Receives the brick offset of the move.
   * @returns True when the window moved.
   */
  followFocus(focus: THREE.Vector3, shift: AudioSpaceGridShift): boolean {
    const x = this.originBrick.x;
    const y = this.originBrick.y;
    const z = this.originBrick.z;
    const offX = worldBrick(focus.x) - (x + this.bricksX / 2);
    const offY = worldBrick(focus.y) - (y + BRICKS_BELOW_FOCUS);
    const offZ = worldBrick(focus.z) - (z + this.bricksZ / 2);
    if (Math.abs(offX) < RECENTER_BRICKS && Math.abs(offY) < RECENTER_BRICKS && Math.abs(offZ) < RECENTER_BRICKS) {
      return false;
    }
    this.placeAround(focus);
    shift.x = this.originBrick.x - x;
    shift.y = this.originBrick.y - y;
    shift.z = this.originBrick.z - z;
    return true;
  }

  /**
   * Returns the cell index holding a world point.
   *
   * @param point World point.
   * @returns Cell index, or -1 outside the window.
   */
  indexOfWorld(point: THREE.Vector3): number {
    const x = Math.floor(point.x / AUDIO_SPACE_GRID_CELL_SIZE) - this.originBrick.x * AUDIO_SPACE_GRID_BRICK_CELLS;
    const y = Math.floor(point.y / AUDIO_SPACE_GRID_CELL_SIZE) - this.originBrick.y * AUDIO_SPACE_GRID_BRICK_CELLS;
    const z = Math.floor(point.z / AUDIO_SPACE_GRID_CELL_SIZE) - this.originBrick.z * AUDIO_SPACE_GRID_BRICK_CELLS;
    if (x < 0 || y < 0 || z < 0 || x >= this.sizeX || y >= this.sizeY || z >= this.sizeZ) {
      return -1;
    }
    return this.cellIndex(x, y, z);
  }

  /**
   * Packs window cell coordinates into an index.
   *
   * @param x Cell x in the window.
   * @param y Cell y in the window.
   * @param z Cell z in the window.
   * @returns Cell index.
   */
  cellIndex(x: number, y: number, z: number): number {
    return x + this.sizeX * (y + this.sizeY * z);
  }

  /**
   * Returns the cell index of a cell inside a brick.
   *
   * @param brick Brick index.
   * @param local Cell number inside the brick.
   * @returns Window cell index.
   */
  cellIndexInBrick(brick: number, local: number): number {
    const n = AUDIO_SPACE_GRID_BRICK_CELLS;
    const bx = brick % this.bricksX;
    const by = Math.floor(brick / this.bricksX) % this.bricksY;
    const bz = Math.floor(brick / (this.bricksX * this.bricksY));
    return this.cellIndex(
      bx * n + (local % n),
      by * n + (Math.floor(local / n) % n),
      bz * n + Math.floor(local / (n * n)),
    );
  }

  /**
   * Writes a point inside a cell, given as fractions of the cell edge.
   *
   * @param index Cell index.
   * @param fx Fraction along x.
   * @param fy Fraction along y.
   * @param fz Fraction along z.
   * @param target Receives the world point.
   * @returns The target.
   */
  readCellPoint(index: number, fx: number, fy: number, fz: number, target: THREE.Vector3): THREE.Vector3 {
    const n = AUDIO_SPACE_GRID_BRICK_CELLS;
    const x = (index % this.sizeX) + this.originBrick.x * n + fx;
    const y = (Math.floor(index / this.sizeX) % this.sizeY) + this.originBrick.y * n + fy;
    const z = Math.floor(index / (this.sizeX * this.sizeY)) + this.originBrick.z * n + fz;
    return target.set(x, y, z).multiplyScalar(AUDIO_SPACE_GRID_CELL_SIZE);
  }

  /**
   * Writes a brick's world bounds.
   *
   * @param brick Brick index.
   * @param target Receives the bounds.
   * @returns The target.
   */
  readBrickBox(brick: number, target: THREE.Box3): THREE.Box3 {
    const span = AUDIO_SPACE_GRID_BRICK_CELLS * AUDIO_SPACE_GRID_CELL_SIZE;
    const bx = (brick % this.bricksX) + this.originBrick.x;
    const by = (Math.floor(brick / this.bricksX) % this.bricksY) + this.originBrick.y;
    const bz = Math.floor(brick / (this.bricksX * this.bricksY)) + this.originBrick.z;
    target.min.set(bx, by, bz).multiplyScalar(span);
    target.max.copy(target.min).addScalar(span);
    return target;
  }

  /**
   * Returns the brick index holding a world brick coordinate, or -1 outside.
   *
   * @param bx World brick x.
   * @param by World brick y.
   * @param bz World brick z.
   * @returns Brick index or -1.
   */
  brickIndexOfWorldBrick(bx: number, by: number, bz: number): number {
    const x = bx - this.originBrick.x;
    const y = by - this.originBrick.y;
    const z = bz - this.originBrick.z;
    if (x < 0 || y < 0 || z < 0 || x >= this.bricksX || y >= this.bricksY || z >= this.bricksZ) {
      return -1;
    }
    return x + this.bricksX * (y + this.bricksY * z);
  }

  /**
   * Writes the face neighbours of a cell inside the window.
   *
   * @param index Cell index.
   * @param target Receives up to six neighbour indices.
   * @returns Neighbour count.
   */
  readFaceNeighbours(index: number, target: Int32Array): number {
    const plane = this.sizeX * this.sizeY;
    const x = index % this.sizeX;
    const y = Math.floor(index / this.sizeX) % this.sizeY;
    const z = Math.floor(index / plane);
    let count = 0;
    if (x > 0) target[count++] = index - 1;
    if (x < this.sizeX - 1) target[count++] = index + 1;
    if (y > 0) target[count++] = index - this.sizeX;
    if (y < this.sizeY - 1) target[count++] = index + this.sizeX;
    if (z > 0) target[count++] = index - plane;
    if (z < this.sizeZ - 1) target[count++] = index + plane;
    return count;
  }

  /**
   * Tells whether a cell lies on the window's outer layer.
   *
   * @param index Cell index.
   * @returns True on the border.
   */
  isOnBorder(index: number): boolean {
    const x = index % this.sizeX;
    const y = Math.floor(index / this.sizeX) % this.sizeY;
    const z = Math.floor(index / (this.sizeX * this.sizeY));
    return x === 0 || y === 0 || z === 0 || x === this.sizeX - 1 || y === this.sizeY - 1 || z === this.sizeZ - 1;
  }
}

/**
 * Returns the world brick coordinate along one axis.
 *
 * @param value World coordinate.
 * @returns Brick coordinate.
 */
export function worldBrick(value: number): number {
  return Math.floor(value / (AUDIO_SPACE_GRID_BRICK_CELLS * AUDIO_SPACE_GRID_CELL_SIZE));
}
