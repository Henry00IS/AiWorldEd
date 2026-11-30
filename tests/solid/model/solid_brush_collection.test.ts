import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { SolidBrushFactory } from '@/solid/brush/solid_brush_factory.js';
import { SolidBrushVisual } from '@/solid/model/solid_brush_visual.js';

/** SolidBrushCollection.findBrush stays correct as the brush list changes. */
describe('SolidBrushCollection.findBrush', () => {
  it('finds every brush, follows reorders and forgets removed brushes', () => {
    const world = new THREE.Group();
    const model = new SolidModel('lookup');
    world.add(model.root);
    const brushes = [0, 1, 2, 3].map((index) => {
      const brush = model.addBoxBrush(1, SolidOperation.Additive, null, false);
      brush.position.set(index * 2, 0, 0);
      brush.pushTransformToMesh();
      return brush;
    });
    for (const brush of brushes) expect(model.findBrush(brush.id)).toBe(brush);
    const last = brushes[3];
    expect(last).toBeDefined();
    if (!last?.mesh) return;
    model.root.remove(last.mesh);
    model.root.add(last.mesh);
    model.syncBrushesFromScene();
    model.syncBrushOrderFromScene();
    for (const brush of brushes) expect(model.findBrush(brush.id)).toBe(brush);
    expect(model.findBrush('missing-id')).toBeUndefined();
  });
});

/**
 * Builds a model with two root brushes and a non-brush child, plus new
 * instances to add: one with a mesh already under the root, one with a
 * parentless mesh, one without a mesh, and a repeat of the first.
 *
 * @returns Model and instances to add, in order.
 */
function batchFixture(): { model: SolidModel; added: SolidBrushInstance[] } {
  const model = new SolidModel('batch');
  new THREE.Group().add(model.root);
  model.addBoxBrush(1, SolidOperation.Additive, null, false);
  model.root.add(new THREE.Group());
  model.addBoxBrush(1, SolidOperation.Subtractive, null, false);
  const box = () => SolidBrushFactory.createCenteredBox(1, 1, 1);
  const rooted = new SolidBrushInstance('rooted', 'rooted', box());
  rooted.attachMesh(SolidBrushVisual.createHullPreview('rooted', rooted.brush, rooted.operation));
  model.root.add(rooted.mesh!);
  const loose = new SolidBrushInstance('loose', 'loose', box());
  loose.attachMesh(SolidBrushVisual.createHullPreview('loose', loose.brush, loose.operation));
  const bare = new SolidBrushInstance('bare', 'bare', box());
  return { model, added: [loose, rooted, bare, loose] };
}

describe('SolidModel.addBrushInstancesBatch', () => {
  it('ends in the same brush list and scene order as adding each brush at the end in turn', () => {
    const batch = batchFixture();
    batch.model.addBrushInstancesBatch(batch.added, 2, false);
    const single = batchFixture();
    for (const instance of single.added) {
      single.model.insertBrushInstance(instance, single.model.getBrushCount(), 2, undefined, false);
    }
    const order = (model: SolidModel) =>
      model.root.children.map((child) => {
        const brush = model.findBrushByMesh(child);
        return brush ? `brush ${model.getBrushes().indexOf(brush)}` : child.type;
      });
    expect(order(batch.model)).toEqual(order(single.model));
    const ids = (model: SolidModel) => model.getBrushes().map((brush, index) => (index < 2 ? index : brush.id));
    expect(ids(batch.model)).toEqual(ids(single.model));
    expect(batch.model.getBrushCount()).toBe(5);
  });
});
