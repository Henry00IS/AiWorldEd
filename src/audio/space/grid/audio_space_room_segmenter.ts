import type { AudioSpaceGridLayout } from '@/audio/space/grid/audio_space_grid_layout.js';
import { AUDIO_SPACE_GRID_SOLID } from '@/audio/space/grid/audio_space_grid_classifier.js';
import { AudioSpacePortalCollector } from '@/audio/space/grid/audio_space_portal_collector.js';
import { AudioSpaceRegionUnion } from '@/audio/space/grid/audio_space_region_union.js';
import { AUDIO_SPACE_CLEARANCE_CAP, AudioSpaceWatershed } from '@/audio/space/grid/audio_space_watershed.js';
import { AudioSpaceRoomMap, gridCellsToVolume, type AudioSpaceRoom } from '@/audio/space/grid/audio_space_room_map.js';

/** Clearance marking a cell not reached yet. */
const CLEARANCE_UNSET = 255;

/** Cells handled per work step. */
const CELLS_PER_STEP = 2048;

/** Stages of one segmentation. */
type SegmenterStage = 'idle' | 'seed' | 'spread' | 'count' | 'order' | 'flood' | 'measure' | 'label' | 'done';

/**
 * Splits the grid's air into rooms in small resumable steps: a clearance
 * (distance to solid) field, then a watershed from the most open cells down,
 * keeping a meeting point as a portal when it is a narrow pinch between two
 * open spaces and joining the regions otherwise.
 */
export class AudioSpaceRoomSegmenter {
  private readonly layout: AudioSpaceGridLayout;
  private readonly clearance: Uint8Array;
  private readonly queue: Int32Array;
  private readonly work: Uint16Array;
  private readonly union = new AudioSpaceRegionUnion();
  private readonly portals = new AudioSpacePortalCollector();
  private readonly maps: [AudioSpaceRoomMap, AudioSpaceRoomMap];
  private readonly neighbours = new Int32Array(6);
  private readonly bucketStarts = new Int32Array(AUDIO_SPACE_CLEARANCE_CAP + 2);
  private readonly levelCounts = new Int32Array(AUDIO_SPACE_CLEARANCE_CAP + 2);
  private readonly watershed: AudioSpaceWatershed;
  private readonly levelOfCell = (index: number): number => this.levelOf(index);
  private readonly roomOfRoot = new Map<number, number>();
  private states: Uint8Array = new Uint8Array(0);
  private stage: SegmenterStage = 'idle';
  private cursor = 0;
  private tail = 0;
  private output = 0;
  private revision = -1;

  /**
   * Allocates the working buffers.
   *
   * @param layout Window layout.
   */
  constructor(layout: AudioSpaceGridLayout) {
    this.layout = layout;
    this.clearance = new Uint8Array(layout.cellCount);
    this.queue = new Int32Array(layout.cellCount);
    this.work = new Uint16Array(layout.cellCount);
    this.watershed = new AudioSpaceWatershed(layout, this.work, this.union, this.portals);
    this.maps = [new AudioSpaceRoomMap(layout.cellCount), new AudioSpaceRoomMap(layout.cellCount)];
  }

  /**
   * Starts a segmentation of the given cell states.
   *
   * @param states Cell states (kept unchanged until the job ends).
   * @param revision Classifier revision the states belong to.
   */
  start(states: Uint8Array, revision: number): void {
    this.states = states;
    this.revision = revision;
    this.union.reset();
    this.portals.reset();
    this.work.fill(0);
    this.outputMap().layout.copyFrom(this.layout);
    this.enterStage('seed');
    this.tail = 0;
  }

  /**
   * Returns the classifier revision of the current or last job.
   *
   * @returns Revision, or -1 before the first job.
   */
  getRevision(): number {
    return this.revision;
  }

  /**
   * Tells whether a job is in progress.
   *
   * @returns True while running.
   */
  isRunning(): boolean {
    return this.stage !== 'idle' && this.stage !== 'done';
  }

  /** Abandons the current job. */
  cancel(): void {
    this.stage = 'idle';
    this.revision = -1;
  }

  /**
   * Runs one step of the job.
   *
   * @returns The finished map when this step completed the job, else null.
   */
  step(): AudioSpaceRoomMap | null {
    const end = this.cursor + CELLS_PER_STEP;
    switch (this.stage) {
      case 'seed':
        return this.runSeed(end);
      case 'spread':
        return this.runSpread(end);
      case 'count':
        return this.runCount(end);
      case 'order':
        return this.runOrder(end);
      case 'flood':
        return this.runFlood();
      case 'measure':
        return this.runMeasure(end);
      case 'label':
        return this.runLabel(end);
      default:
        return null;
    }
  }

  /**
   * Seeds the clearance field with every solid cell.
   *
   * @param end Cursor end of this step.
   * @returns Null (never finishes the job).
   */
  private runSeed(end: number): null {
    const limit = Math.min(end, this.layout.cellCount);
    for (; this.cursor < limit; this.cursor++) {
      const solid = this.states[this.cursor] === AUDIO_SPACE_GRID_SOLID;
      this.clearance[this.cursor] = solid ? 0 : CLEARANCE_UNSET;
      if (solid) {
        this.queue[this.tail++] = this.cursor;
      }
    }
    if (this.cursor >= this.layout.cellCount) {
      this.enterStage('spread');
    }
    return null;
  }

  /**
   * Spreads clearance outward from solid, breadth first.
   *
   * @param end Cursor end of this step.
   * @returns Null (never finishes the job).
   */
  private runSpread(end: number): null {
    for (; this.cursor < this.tail && this.cursor < end; this.cursor++) {
      const index = this.queue[this.cursor] ?? 0;
      const next = (this.clearance[index] ?? 0) + 1;
      if (next > AUDIO_SPACE_CLEARANCE_CAP) {
        continue;
      }
      const count = this.layout.readFaceNeighbours(index, this.neighbours);
      for (let slot = 0; slot < count; slot++) {
        const neighbour = this.neighbours[slot] ?? 0;
        if (this.clearance[neighbour] === CLEARANCE_UNSET) {
          this.clearance[neighbour] = next;
          this.queue[this.tail++] = neighbour;
        }
      }
    }
    if (this.cursor >= this.tail) {
      this.levelCounts.fill(0);
      this.enterStage('count');
    }
    return null;
  }

  /**
   * Sorts air cells by clearance, most open first, into the queue.
   *
   * @param end Cursor end of this step.
   * @returns Null (never finishes the job).
   */
  private runOrder(end: number): null {
    const limit = Math.min(end, this.layout.cellCount);
    for (; this.cursor < limit; this.cursor++) {
      const level = this.levelOf(this.cursor);
      if (level > 0) {
        this.queue[this.bucketStarts[level]!++] = this.cursor;
      }
    }
    if (this.cursor >= this.layout.cellCount) {
      this.watershed.begin({ order: this.queue, levelEnds: this.bucketStarts, levelOf: this.levelOfCell });
      this.enterStage('flood');
    }
    return null;
  }

  /**
   * Floods regions in clearance order, deciding portals at meetings.
   *
   * @returns Null (never finishes the job).
   */
  private runFlood(): null {
    if (this.watershed.step(CELLS_PER_STEP)) {
      this.enterStage('measure');
    }
    return null;
  }

  /**
   * Counts cells per region, then joins regions across wide openings.
   *
   * @param end Cursor end of this step.
   * @returns Null (never finishes the job).
   */
  private runMeasure(end: number): null {
    const limit = Math.min(end, this.layout.cellCount);
    for (; this.cursor < limit; this.cursor++) {
      const label = this.work[this.cursor] ?? 0;
      if (label !== 0) {
        this.union.addCell(this.union.find(label));
      }
    }
    if (this.cursor >= this.layout.cellCount) {
      this.portals.joinWideOpenings(this.union);
      this.roomOfRoot.clear();
      this.enterStage('label');
    }
    return null;
  }

  /**
   * Writes final room ids and gathers room facts.
   *
   * @param end Cursor end of this step.
   * @returns The finished map after the last cell.
   */
  private runLabel(end: number): AudioSpaceRoomMap | null {
    const map = this.outputMap();
    const limit = Math.min(end, this.layout.cellCount);
    for (; this.cursor < limit; this.cursor++) {
      const label = this.work[this.cursor] ?? 0;
      map.labels[this.cursor] = label === 0 ? 0 : this.roomIdOf(map, this.union.find(label), this.cursor);
    }
    if (this.cursor < this.layout.cellCount) {
      return null;
    }
    map.portals = this.portals.build(this.union, this.roomOfRoot);
    this.stage = 'done';
    this.output = 1 - this.output;
    return map;
  }

  /**
   * Returns (creating on first use) the room id of a region root, and notes
   * when a room reaches the window border.
   *
   * @param map Map being written.
   * @param root Region root.
   * @param index Cell index.
   * @returns Room id.
   */
  private roomIdOf(map: AudioSpaceRoomMap, root: number, index: number): number {
    let id = this.roomOfRoot.get(root);
    if (id === undefined) {
      id = this.roomOfRoot.size + 1;
      this.roomOfRoot.set(root, id);
      map.rooms[id - 1] = createRoom(id, gridCellsToVolume(this.union.getSize(root)));
    }
    const room = map.rooms[id - 1];
    if (room && room.enclosed && this.layout.isOnBorder(index)) {
      room.enclosed = false;
    }
    return id;
  }

  /**
   * Counts cells per clearance level, then sets where each level's run starts,
   * most open first.
   *
   * @param end Cursor end of this step.
   * @returns Null (never finishes the job).
   */
  private runCount(end: number): null {
    const limit = Math.min(end, this.layout.cellCount);
    for (; this.cursor < limit; this.cursor++) {
      this.levelCounts[this.levelOf(this.cursor)]!++;
    }
    if (this.cursor < this.layout.cellCount) {
      return null;
    }
    let start = 0;
    for (let level = AUDIO_SPACE_CLEARANCE_CAP; level >= 1; level--) {
      this.bucketStarts[level] = start;
      start += this.levelCounts[level] ?? 0;
    }
    this.enterStage('order');
    return null;
  }

  /**
   * Returns a cell's clearance level, with far air at the cap.
   *
   * @param index Cell index.
   * @returns 0 for solid, otherwise 1 to the cap.
   */
  private levelOf(index: number): number {
    const value = this.clearance[index] ?? 0;
    return value === CLEARANCE_UNSET ? AUDIO_SPACE_CLEARANCE_CAP : value;
  }

  /**
   * Returns the map the current job writes.
   *
   * @returns Output map.
   */
  private outputMap(): AudioSpaceRoomMap {
    return this.output === 0 ? this.maps[0] : this.maps[1];
  }

  /**
   * Moves to a stage and rewinds the cursor.
   *
   * @param stage Next stage.
   */
  private enterStage(stage: SegmenterStage): void {
    this.stage = stage;
    this.cursor = 0;
    if (stage === 'label') {
      this.outputMap().rooms = [];
    }
  }
}

/**
 * Creates a room record.
 *
 * @param id Room id.
 * @param volume Air volume.
 * @returns Room, enclosed until it is seen touching the border.
 */
function createRoom(id: number, volume: number): AudioSpaceRoom {
  return { id, volume, enclosed: true };
}
