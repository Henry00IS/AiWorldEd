import * as THREE from 'three';
import type { AudioSpaceFrameBudget } from '@/audio/space/budget/audio_space_frame_budget.js';
import {
  AudioSpaceBrushChangeTracker,
  type AudioSpaceBrushChanges,
} from '@/audio/space/grid/audio_space_brush_change_tracker.js';
import { AudioSpaceGridClassifier } from '@/audio/space/grid/audio_space_grid_classifier.js';
import { AudioSpaceGridLayout, type AudioSpaceGridShift } from '@/audio/space/grid/audio_space_grid_layout.js';
import type { AudioSpaceRoomMap } from '@/audio/space/grid/audio_space_room_map.js';
import { AudioSpaceRoomSegmenter } from '@/audio/space/grid/audio_space_room_segmenter.js';
import { AudioSpaceSolidSampler } from '@/audio/space/grid/audio_space_solid_sampler.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import type { SolidModel } from '@/solid/model/solid_model.js';

/**
 * Most work steps per frame, so a clock that does not advance (tests, a stalled
 * timer) cannot loop forever.
 */
export const AUDIO_SPACE_GRID_STEPS_PER_FRAME = 96;

/** Brushes compared per step of a change pass. */
const BRUSHES_COMPARED_PER_STEP = 64;

/** Brushes prepared per step of a snapshot rebuild. */
const BRUSHES_PREPARED_PER_STEP = 2;

/**
 * Bytes per window cell: state and its move buffer, clearance, sort queue,
 * flood queue, working labels, and two finished label maps.
 */
const GRID_BYTES_PER_CELL = 1 + 1 + 1 + 4 + 4 + 2 + 2 + 2;

/** Bytes of the fixed region tables. */
const GRID_FIXED_BYTES = 65536 * (2 + 1 + 4);

/** Window buffers, created when the world first has solid models. */
interface RoomGridBuffers {
  layout: AudioSpaceGridLayout;
  classifier: AudioSpaceGridClassifier;
  segmenter: AudioSpaceRoomSegmenter;
}

/**
 * Rooms around the listener from the solid models: a dense window of small
 * cells classified with plane tests on convex brushes, split into rooms by a
 * watershed, with portals where rooms meet. Brush changes reclassify only the
 * bricks they touch; all work runs in small steps inside the frame budget, and
 * the last finished map stays in use until the next one is ready.
 */
export class AudioSpaceRoomGrid {
  private readonly solids = new AudioSpaceSolidSampler();
  private readonly brushes = new AudioSpaceBrushChangeTracker();
  private readonly shift: AudioSpaceGridShift = { x: 0, y: 0, z: 0 };
  private readonly fingerprintOf = (instance: SolidBrushInstance): number | null =>
    this.brushes.getFingerprint(instance);
  private models: readonly SolidModel[] = [];
  private buffers: RoomGridBuffers | null = null;
  private map: AudioSpaceRoomMap | null = null;
  private placed = false;

  /**
   * Starts looking for brush changes in the world's solid models; the diff
   * itself runs in small steps during {@link work}.
   *
   * @param models Solid models in the world.
   */
  refresh(models: readonly SolidModel[]): void {
    this.models = models;
    this.brushes.begin(models);
  }

  /**
   * Runs grid work until the budget or the step limit runs out.
   *
   * @param budget Frame budget.
   * @param focus Listener position.
   */
  work(budget: AudioSpaceFrameBudget, focus: THREE.Vector3): void {
    for (let step = 0; step < AUDIO_SPACE_GRID_STEPS_PER_FRAME && budget.hasTimeLeft(); step++) {
      if (!this.stepOnce(focus)) {
        return;
      }
    }
  }

  /**
   * Tells whether every cell is classified and the latest map is current.
   *
   * @returns True when no grid work is left (or no solid models exist).
   */
  isIdle(): boolean {
    const buffers = this.buffers;
    if (this.brushes.isRunning() || !this.solids.isReady() || !buffers) {
      return !this.brushes.isRunning() && this.solids.isReady();
    }
    const { classifier, segmenter } = buffers;
    return (
      this.placed &&
      classifier.isComplete() &&
      !segmenter.isRunning() &&
      segmenter.getRevision() === classifier.getRevision()
    );
  }

  /**
   * Returns the latest finished room map.
   *
   * @returns Map, or null before the first segmentation.
   */
  getMap(): AudioSpaceRoomMap | null {
    return this.map;
  }

  /**
   * Returns the room holding a world point in the latest map.
   *
   * @param point World point.
   * @returns Room id, or 0 when unknown.
   */
  roomAt(point: THREE.Vector3): number {
    return this.map ? this.map.roomAt(point) : 0;
  }

  /**
   * Returns the bytes held by the grid buffers.
   *
   * @returns Bytes (0 without solid models).
   */
  getMemoryBytes(): number {
    return this.buffers ? this.buffers.layout.cellCount * GRID_BYTES_PER_CELL + GRID_FIXED_BYTES : 0;
  }

  /** Forgets every brush, cell and room, freeing the buffers. */
  clear(): void {
    this.brushes.clear();
    this.release();
  }

  /**
   * Does one unit of work: compare brushes, prepare the solid snapshot,
   * classify cells, or segment rooms, in that order of priority.
   *
   * @param focus Listener position.
   * @returns False when nothing is left to do.
   */
  private stepOnce(focus: THREE.Vector3): boolean {
    if (this.brushes.isRunning()) {
      const changes = this.brushes.step(BRUSHES_COMPARED_PER_STEP);
      if (changes) {
        this.applyBrushChanges(changes);
      }
      return true;
    }
    if (!this.solids.isReady()) {
      this.solids.prepareStep(BRUSHES_PREPARED_PER_STEP, this.fingerprintOf);
      return true;
    }
    return this.buffers ? this.stepCells(this.buffers, focus) : false;
  }

  /**
   * Classifies a few cells, or segments when classification is done and the
   * cells changed since the last map.
   *
   * @param buffers Window buffers.
   * @param focus Listener position.
   * @returns False when nothing is left to do.
   */
  private stepCells(buffers: RoomGridBuffers, focus: THREE.Vector3): boolean {
    this.followFocus(buffers, focus);
    if (!this.solids.hasModels()) {
      this.release();
      return false;
    }
    const { classifier, segmenter } = buffers;
    if (classifier.step(this.solids, focus)) {
      return true;
    }
    if (segmenter.getRevision() !== classifier.getRevision()) {
      segmenter.start(classifier.getStates(), classifier.getRevision());
    }
    const finished = segmenter.isRunning() ? segmenter.step() : null;
    if (finished) {
      this.map = finished;
    }
    return segmenter.isRunning() || finished !== null;
  }

  /**
   * Rebuilds the solid snapshot and marks the changed bricks pending.
   *
   * @param changes Brush diff.
   */
  private applyBrushChanges(changes: AudioSpaceBrushChanges): void {
    if (!changes.all && changes.boxes.length === 0) {
      return;
    }
    this.solids.beginRebuild(this.models);
    if (this.models.length === 0) {
      this.release();
      return;
    }
    const buffers = this.ensureBuffers();
    if (changes.all || !this.placed) {
      buffers.classifier.markAllPending();
    }
    changes.boxes.forEach((box) => buffers.classifier.markBoxPending(box));
  }

  /**
   * Places the window on first use and moves it with the listener.
   *
   * @param buffers Window buffers.
   * @param focus Listener position.
   */
  private followFocus(buffers: RoomGridBuffers, focus: THREE.Vector3): void {
    if (!this.placed) {
      buffers.layout.placeAround(focus);
      buffers.classifier.markAllPending();
      this.placed = true;
      return;
    }
    if (buffers.layout.followFocus(focus, this.shift)) {
      buffers.classifier.applyShift(this.shift);
      buffers.segmenter.cancel();
    }
  }

  /**
   * Returns the window buffers, creating them on first use.
   *
   * @returns Buffers.
   */
  private ensureBuffers(): RoomGridBuffers {
    if (!this.buffers) {
      const layout = new AudioSpaceGridLayout();
      this.buffers = {
        layout,
        classifier: new AudioSpaceGridClassifier(layout),
        segmenter: new AudioSpaceRoomSegmenter(layout),
      };
      this.placed = false;
    }
    return this.buffers;
  }

  /** Drops the window buffers and the map. */
  private release(): void {
    this.buffers = null;
    this.map = null;
    this.placed = false;
  }
}
