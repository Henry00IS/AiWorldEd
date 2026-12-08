import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { SolidModel } from '@/solid/model/solid_model.js';
import {
  AUDIO_SPACE_BRUSH_CHANGE_MAXIMUM,
  AudioSpaceBrushChangeTracker,
  type AudioSpaceBrushChanges,
} from '@/audio/space/grid/audio_space_brush_change_tracker.js';
import { addTestBrush, createTestSolidWorld } from './audio_space_grid_test_world.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/**
 * Runs one whole diff pass.
 *
 * @param tracker Tracker.
 * @param models Solid models.
 * @returns Pass result.
 */
function diff(tracker: AudioSpaceBrushChangeTracker, models: SolidModel[]): AudioSpaceBrushChanges {
  tracker.begin(models);
  for (let step = 0; step < 1000; step++) {
    const changes = tracker.step(7);
    if (changes) return changes;
  }
  throw new Error('diff did not finish');
}

describe('AudioSpaceBrushChangeTracker', () => {
  it('reports new brushes, then nothing, then old and new bounds of a moved brush', () => {
    const solid = createTestSolidWorld();
    const brush = addTestBrush(solid, at(0, 0, 0), at(2, 2, 2));
    const tracker = new AudioSpaceBrushChangeTracker();
    expect(diff(tracker, [solid.model]).boxes).toHaveLength(1);
    expect(diff(tracker, [solid.model]).boxes).toHaveLength(0);
    brush.position.x += 10;
    brush.pushTransformToMesh();
    solid.world.updateMatrixWorld(true);
    const moved = diff(tracker, [solid.model]).boxes;
    expect(moved).toHaveLength(2);
    expect(moved[0]?.min.x).toBeCloseTo(0, 6);
    expect(moved[1]?.min.x).toBeCloseTo(10, 6);
  });

  it('reports the old bounds of a deleted brush or a removed model, and hiding counts as a change', () => {
    const solid = createTestSolidWorld();
    const kept = addTestBrush(solid, at(0, 0, 0), at(2, 2, 2));
    const removed = addTestBrush(solid, at(5, 0, 0), at(7, 2, 2));
    const tracker = new AudioSpaceBrushChangeTracker();
    diff(tracker, [solid.model]);
    solid.model.removeBrush(removed.id, true, false);
    const deleted = diff(tracker, [solid.model]).boxes;
    expect(deleted.some((box) => box.min.x > 4)).toBe(true);
    if (kept.mesh) kept.mesh.visible = false;
    expect(diff(tracker, [solid.model]).boxes.length).toBeGreaterThan(0);
    expect(diff(tracker, []).boxes).toHaveLength(1);
  });

  it('reports a change of everything when too many brushes change at once', () => {
    const solid = createTestSolidWorld();
    for (let index = 0; index <= AUDIO_SPACE_BRUSH_CHANGE_MAXIMUM; index++) {
      addTestBrush(solid, at(index * 3, 0, 0), at(index * 3 + 1, 1, 1));
    }
    const changes = diff(new AudioSpaceBrushChangeTracker(), [solid.model]);
    expect(changes.all).toBe(true);
    expect(changes.boxes).toHaveLength(0);
  });
});
