import * as THREE from 'three';
import { isSolidBrushMarkedNonConvex } from '@/edit/transform/brush_edit_convexity.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import type { SolidModel } from '@/solid/model/solid_model.js';

/** Last seen state of one brush. */
interface BrushRecord {
  fingerprint: number;
  bounds: THREE.Box3;
  pass: number;
}

/** More changed brushes than this are reported as one change of everything. */
export const AUDIO_SPACE_BRUSH_CHANGE_MAXIMUM = 128;

/** Result of one brush diff. */
export interface AudioSpaceBrushChanges {
  /** True when the whole world should be treated as changed. */
  all: boolean;
  /** World bounds of every changed brush, old and new. */
  boxes: THREE.Box3[];
}

/**
 * Finds which solid brushes moved, changed shape, operation, order or
 * visibility since the last pass, and reports their old and new world bounds,
 * so only the room grid bricks they touch are classified again. A pass walks
 * the brushes a few at a time so it fits in the frame budget.
 */
export class AudioSpaceBrushChangeTracker {
  private readonly records = new Map<SolidBrushInstance, BrushRecord>();
  private models: readonly SolidModel[] = [];
  private changes: AudioSpaceBrushChanges | null = null;
  private pass = 0;
  private modelCursor = 0;
  private brushCursor = 0;

  /**
   * Starts a pass over the given models unless one is running.
   *
   * @param models Solid models in the world.
   */
  begin(models: readonly SolidModel[]): void {
    if (this.changes) {
      return;
    }
    this.models = models;
    this.changes = { all: false, boxes: [] };
    this.pass++;
    this.modelCursor = 0;
    this.brushCursor = 0;
  }

  /**
   * Tells whether a pass is running.
   *
   * @returns True mid pass.
   */
  isRunning(): boolean {
    return this.changes !== null;
  }

  /**
   * Compares up to a number of brushes.
   *
   * @param limit Brushes to compare.
   * @returns The pass result when this step finished it, else null.
   */
  step(limit: number): AudioSpaceBrushChanges | null {
    const changes = this.changes;
    if (!changes) {
      return null;
    }
    for (let used = 0; used < limit && this.modelCursor < this.models.length; used++) {
      this.visitNext(changes);
    }
    if (this.modelCursor < this.models.length) {
      return null;
    }
    this.finishPass(changes);
    return changes;
  }

  /**
   * Returns the fingerprint a brush had at its last comparison.
   *
   * @param instance Brush instance.
   * @returns Fingerprint, or null when not tracked.
   */
  getFingerprint(instance: SolidBrushInstance): number | null {
    return this.records.get(instance)?.fingerprint ?? null;
  }

  /** Forgets every brush and stops a running pass. */
  clear(): void {
    this.records.clear();
    this.changes = null;
    this.models = [];
  }

  /**
   * Compares the brush under the cursor and advances.
   *
   * @param changes Receives changed bounds.
   */
  private visitNext(changes: AudioSpaceBrushChanges): void {
    const brushes = this.models[this.modelCursor]?.getBrushes() ?? [];
    const instance = brushes[this.brushCursor];
    if (instance) {
      this.visit(instance, this.brushCursor, changes);
    }
    this.brushCursor++;
    if (this.brushCursor >= brushes.length) {
      this.modelCursor++;
      this.brushCursor = 0;
    }
  }

  /**
   * Compares one brush with its record.
   *
   * @param instance Brush instance.
   * @param order Position in its model's evaluation order.
   * @param changes Receives changed bounds.
   */
  private visit(instance: SolidBrushInstance, order: number, changes: AudioSpaceBrushChanges): void {
    const mesh = instance.mesh;
    if (!mesh) {
      return;
    }
    const fingerprint = fingerprintBrush(instance, mesh, order);
    const record = this.records.get(instance);
    if (record && record.fingerprint === fingerprint) {
      record.pass = this.pass;
      return;
    }
    const bounds = instance.brush.computeLocalBounds().applyMatrix4(mesh.matrixWorld);
    if (record) {
      changes.boxes.push(record.bounds);
    }
    changes.boxes.push(bounds);
    this.records.set(instance, { fingerprint, bounds, pass: this.pass });
  }

  /**
   * Reports brushes not seen this pass as removed and ends the pass.
   *
   * @param changes Pass result.
   */
  private finishPass(changes: AudioSpaceBrushChanges): void {
    for (const [instance, record] of this.records) {
      if (record.pass !== this.pass) {
        changes.boxes.push(record.bounds);
        this.records.delete(instance);
      }
    }
    if (changes.boxes.length > AUDIO_SPACE_BRUSH_CHANGE_MAXIMUM) {
      changes.all = true;
      changes.boxes.length = 0;
    }
    this.changes = null;
  }
}

/**
 * Hashes everything about a brush that changes its solid volume.
 *
 * @param instance Brush instance.
 * @param mesh Brush mesh.
 * @param order Evaluation order.
 * @returns Fingerprint.
 */
function fingerprintBrush(instance: SolidBrushInstance, mesh: THREE.Object3D, order: number): number {
  let hash = order * 7.31 + instance.operation * 3.17;
  hash += (mesh.visible ? 1.13 : 0) + (isSolidBrushMarkedNonConvex(mesh) ? 2.29 : 0);
  const elements = mesh.matrixWorld.elements;
  for (let index = 0; index < 16; index++) {
    hash = hash * 1.0001 + (elements[index] ?? 0) * (index + 1.5);
  }
  const vertices = instance.brush.vertices;
  for (let index = 0; index < vertices.length; index++) {
    const vertex = vertices[index];
    hash = hash * 1.0001 + (vertex ? vertex.x * 1.7 + vertex.y * 2.3 + vertex.z * 2.9 : 0) * (index + 1);
  }
  return Number.isFinite(hash) ? hash : 0;
}
