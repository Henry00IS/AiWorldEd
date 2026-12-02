import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SolidLiveSlicer } from '@/solid/controller/solid_live_slicer.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';

/**
 * Builds a model of overlapping boxes, compiled once.
 *
 * @returns Model and its brushes.
 */
function modelBuild(): { model: SolidModel; brushes: SolidBrushInstance[] } {
  const model = new SolidModel('Sliced');
  const brushes: SolidBrushInstance[] = [];
  for (let index = 0; index < 9; index++) {
    const operation = index % 4 === 3 ? SolidOperation.Subtractive : SolidOperation.Additive;
    const brush = model.addBoxBrush(2, operation);
    brush.position.set((index % 3) * 1.5, (index % 2) * 0.4, Math.floor(index / 3) * 1.5);
    brush.pushTransformToMesh();
    brushes.push(brush);
  }
  model.syncBrushesFromScene();
  model.rebuild(true);
  return { model, brushes };
}

/**
 * Moves the middle brush like one drag sample.
 *
 * @param model Model.
 * @param brushes Brushes.
 * @param step Sample number.
 * @returns The dragged mesh.
 */
function dragSample(model: SolidModel, brushes: SolidBrushInstance[], step: number): THREE.Mesh {
  const mesh = brushes[4]?.mesh ?? new THREE.Mesh();
  mesh.position.set(1.5 + step * 0.3, 0.2, 1.5 + step * 0.1);
  model.prepareLiveBrushEdit([mesh]);
  return mesh;
}

/**
 * Reads the result positions as a sorted list of rounded vertex keys.
 *
 * @param model Model.
 * @returns Vertex keys.
 */
function resultKeys(model: SolidModel): string[] {
  const position = model.getResultMesh().geometry.getAttribute('position');
  const keys: string[] = [];
  for (let index = 0; index < position.count; index++)
    keys.push([position.getX(index), position.getY(index), position.getZ(index)].map((v) => v.toFixed(3)).join(','));
  return keys.sort();
}

describe('SolidLiveSlicer', () => {
  it('builds the same live result as the one-piece rebuild, over several frames', () => {
    const sliced = modelBuild();
    const reference = modelBuild();
    const frames: (() => void)[] = [];
    const slicer = new SolidLiveSlicer(0, (run) => frames.push(run));
    let updated: THREE.Mesh[] | null = null;
    dragSample(sliced.model, sliced.brushes, 1);
    slicer.start(
      [sliced.model],
      () => true,
      (meshes) => (updated = meshes),
    );
    let steps = 1;
    while (frames.length > 0 && steps < 100) {
      frames.shift()?.();
      steps += 1;
    }
    expect(steps).toBeGreaterThan(2);
    expect(updated).toEqual([sliced.model.getResultMeshForSync()]);
    dragSample(reference.model, reference.brushes, 1);
    reference.model.rebuildLive();
    expect(resultKeys(sliced.model)).toEqual(resultKeys(reference.model));
  });

  it('finishes the running compile when a commit drains it, and the commit result matches', () => {
    const sliced = modelBuild();
    const reference = modelBuild();
    const frames: (() => void)[] = [];
    const slicer = new SolidLiveSlicer(0, (run) => frames.push(run));
    let isDone = false;
    dragSample(sliced.model, sliced.brushes, 1);
    slicer.start(
      [sliced.model],
      () => true,
      () => (isDone = true),
    );
    expect(slicer.isRunning()).toBe(true);
    const mesh = dragSample(sliced.model, sliced.brushes, 2);
    slicer.drain();
    expect(slicer.isRunning()).toBe(false);
    frames.forEach((run) => run());
    expect(isDone).toBe(false);
    sliced.model.syncSelectedBrushesFromScene([mesh]);
    sliced.model.finalizeAfterInteractiveEdit();
    const referenceMesh = dragSample(reference.model, reference.brushes, 2);
    reference.model.syncSelectedBrushesFromScene([referenceMesh]);
    reference.model.rebuildLive();
    reference.model.finalizeAfterInteractiveEdit();
    expect(resultKeys(sliced.model)).toEqual(resultKeys(reference.model));
  });

  it('lets any other compile on the model finish a running slice first', () => {
    const sliced = modelBuild();
    const frames: (() => void)[] = [];
    const slicer = new SolidLiveSlicer(0, (run) => frames.push(run));
    dragSample(sliced.model, sliced.brushes, 1);
    let isDone = false;
    slicer.start(
      [sliced.model],
      () => true,
      () => (isDone = true),
    );
    sliced.model.rebuild(true);
    const full = resultKeys(sliced.model);
    while (frames.length > 0) frames.shift()?.();
    expect(isDone).toBe(true);
    expect(full.length).toBeGreaterThan(0);
    const fresh = modelBuild();
    const freshMesh = dragSample(fresh.model, fresh.brushes, 1);
    fresh.model.syncSelectedBrushesFromScene([freshMesh]);
    fresh.model.rebuild(true);
    expect(full).toEqual(resultKeys(fresh.model));
  });
});
