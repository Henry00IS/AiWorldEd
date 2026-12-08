import type { AudioSpaceGridLayout } from '@/audio/space/grid/audio_space_grid_layout.js';
import type { AudioSpacePortalCollector } from '@/audio/space/grid/audio_space_portal_collector.js';
import { AUDIO_SPACE_REGION_MAXIMUM, type AudioSpaceRegionUnion } from '@/audio/space/grid/audio_space_region_union.js';

/** Largest clearance tracked (cells); farther air counts as this. */
export const AUDIO_SPACE_CLEARANCE_CAP = 15;

/** A saddle at most this clearance (cells) may become a portal. */
const PORTAL_MAX_CLEARANCE = 2;

/** A saddle becomes a portal when at most this share of both peaks. */
const PORTAL_PEAK_RATIO = 0.55;

/** Label marking a cell waiting in the queue. */
const QUEUED = AUDIO_SPACE_REGION_MAXIMUM + 1;

/** Work inside one clearance level. */
type WatershedPhase = 'collect' | 'grow' | 'seed';

/** Inputs of one flood. */
export interface AudioSpaceWatershedInput {
  /** Air cells sorted by clearance, most open first. */
  order: Int32Array;
  /** End of each clearance level's run in {@link order}. */
  levelEnds: Int32Array;
  /** Clearance level of a cell. */
  levelOf: (index: number) => number;
}

/**
 * Immersion watershed over the clearance field, one level at a time from the
 * most open: each level first grows the regions already present, breadth first,
 * and only then starts new regions in what is left. Where two regions meet at a
 * narrow pinch they stay apart and the meeting cell is recorded as a portal;
 * elsewhere they join.
 */
export class AudioSpaceWatershed {
  private readonly layout: AudioSpaceGridLayout;
  private readonly work: Uint16Array;
  private readonly union: AudioSpaceRegionUnion;
  private readonly portals: AudioSpacePortalCollector;
  private readonly fifo: Int32Array;
  private readonly neighbours = new Int32Array(6);
  private input: AudioSpaceWatershedInput | null = null;
  private level = 0;
  private phase: WatershedPhase = 'collect';
  private cursor = 0;
  private head = 0;
  private tail = 0;
  private seeding = false;

  /**
   * Creates a flood over shared buffers.
   *
   * @param layout Window layout.
   * @param work Region label per cell (written).
   * @param union Region union.
   * @param portals Portal collector.
   */
  constructor(
    layout: AudioSpaceGridLayout,
    work: Uint16Array,
    union: AudioSpaceRegionUnion,
    portals: AudioSpacePortalCollector,
  ) {
    this.layout = layout;
    this.work = work;
    this.union = union;
    this.portals = portals;
    this.fifo = new Int32Array(layout.cellCount);
  }

  /**
   * Starts a flood.
   *
   * @param input Sorted cells and levels.
   */
  begin(input: AudioSpaceWatershedInput): void {
    this.input = input;
    this.enterLevel(AUDIO_SPACE_CLEARANCE_CAP);
  }

  /**
   * Floods up to a number of cells.
   *
   * @param limit Cells to handle.
   * @returns True when the flood is complete.
   */
  step(limit: number): boolean {
    for (let used = 0; used < limit; used++) {
      if (this.level < 1) {
        return true;
      }
      this.advance();
    }
    return this.level < 1;
  }

  /** Handles one cell of the current phase. */
  private advance(): void {
    if (this.phase === 'grow') {
      this.growOne();
    } else if (this.cursor < this.levelEnd()) {
      const index = this.input?.order[this.cursor++] ?? 0;
      if (this.phase === 'collect') {
        this.collectOne(index);
      } else {
        this.seedOne(index);
      }
    } else if (this.phase === 'collect') {
      this.startGrow(false);
    } else {
      this.enterLevel(this.level - 1);
    }
  }

  /**
   * Queues a cell of this level that touches a region.
   *
   * @param index Cell index.
   */
  private collectOne(index: number): void {
    const count = this.layout.readFaceNeighbours(index, this.neighbours);
    for (let slot = 0; slot < count; slot++) {
      const label = this.work[this.neighbours[slot] ?? 0] ?? 0;
      if (label !== 0 && label !== QUEUED) {
        this.push(index);
        return;
      }
    }
  }

  /**
   * Starts a region at a cell nobody reached and floods its level from it.
   *
   * @param index Cell index.
   */
  private seedOne(index: number): void {
    if (this.work[index] !== 0) {
      return;
    }
    this.work[index] = this.union.create(this.level);
    this.queueSameLevelNeighbours(index);
    this.startGrow(true);
  }

  /**
   * Settles the next queued cell and queues its unreached neighbours on this
   * level.
   */
  private growOne(): void {
    if (this.head >= this.tail) {
      this.phase = 'seed';
      if (!this.seeding) {
        this.cursor = this.levelStart();
      }
      return;
    }
    const index = this.fifo[this.head++] ?? 0;
    this.work[index] = this.joinNeighbourRegions(index) || this.union.create(this.level);
    this.queueSameLevelNeighbours(index);
  }

  /**
   * Queues the unreached neighbours of a cell on the current level.
   *
   * @param index Cell index.
   */
  private queueSameLevelNeighbours(index: number): void {
    const levelOf = this.input?.levelOf;
    const count = this.layout.readFaceNeighbours(index, this.neighbours);
    for (let slot = 0; slot < count; slot++) {
      const neighbour = this.neighbours[slot] ?? 0;
      if (this.work[neighbour] === 0 && levelOf?.(neighbour) === this.level) {
        this.push(neighbour);
      }
    }
  }

  /**
   * Joins the regions of a cell's settled neighbours, or keeps them apart
   * through a portal when the cell is a narrow pinch.
   *
   * @param index Cell index.
   * @returns Region for the cell, or 0 without settled neighbours.
   */
  private joinNeighbourRegions(index: number): number {
    let label = 0;
    const count = this.layout.readFaceNeighbours(index, this.neighbours);
    for (let slot = 0; slot < count; slot++) {
      const neighbourLabel = this.work[this.neighbours[slot] ?? 0] ?? 0;
      if (neighbourLabel === 0 || neighbourLabel === QUEUED) {
        continue;
      }
      const root = this.union.find(neighbourLabel);
      if (label === 0 || root === label) {
        label = root;
      } else if (this.isPortalPinch(label, root)) {
        this.portals.record(label, root, index, this.layout);
      } else {
        this.union.join(label, root);
      }
    }
    return label;
  }

  /**
   * Tells whether a meeting between two regions at the current level is a
   * narrow pinch.
   *
   * @param rootA First region root.
   * @param rootB Second region root.
   * @returns True to keep the regions apart.
   */
  private isPortalPinch(rootA: number, rootB: number): boolean {
    const lowerPeak = Math.min(this.union.getPeak(rootA), this.union.getPeak(rootB));
    return this.level <= PORTAL_MAX_CLEARANCE && this.level <= PORTAL_PEAK_RATIO * lowerPeak;
  }

  /**
   * Adds a cell to the queue.
   *
   * @param index Cell index.
   */
  private push(index: number): void {
    this.work[index] = QUEUED;
    this.fifo[this.tail++] = index;
  }

  /**
   * Switches to growing the queued cells.
   *
   * @param seeding True when growing from a new seed mid scan.
   */
  private startGrow(seeding: boolean): void {
    this.phase = 'grow';
    this.seeding = seeding;
  }

  /**
   * Starts a clearance level.
   *
   * @param level Level to flood.
   */
  private enterLevel(level: number): void {
    this.level = level;
    this.phase = 'collect';
    this.cursor = this.levelStart();
    this.head = 0;
    this.tail = 0;
    this.seeding = false;
  }

  /**
   * Returns where the current level's run starts.
   *
   * @returns Order index.
   */
  private levelStart(): number {
    return this.level >= AUDIO_SPACE_CLEARANCE_CAP ? 0 : (this.input?.levelEnds[this.level + 1] ?? 0);
  }

  /**
   * Returns where the current level's run ends.
   *
   * @returns Order index.
   */
  private levelEnd(): number {
    return this.input?.levelEnds[this.level] ?? 0;
  }
}
