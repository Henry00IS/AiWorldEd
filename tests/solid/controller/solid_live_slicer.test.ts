import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SolidLiveSlicer } from '@/solid/controller/solid_live_slicer.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { getFaceTextureMapsLive } from '@/texture/uv/face_texture_storage.js';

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

/**
 * Reads the result's material draw groups and face map regions.
 *
 * @param model Model.
 * @returns Groups and face map triangle counts with their UV matrices.
 */
function layoutOf(model: SolidModel): unknown {
  const mesh = model.getResultMesh();
  const maps = getFaceTextureMapsLive(mesh);
  return {
    groups: mesh.geometry.groups.map((group) => [group.start, group.count, group.materialIndex]),
    maps: maps.map((entry) => [entry.triangleIndices.length, JSON.stringify(entry.mapping.uv)]),
  };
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

  it('spreads the release compile of a commit over frames with the same result, materials and face maps', () => {
    const sliced = modelBuild();
    const reference = modelBuild();
    const frames: (() => void)[] = [];
    const slicer = new SolidLiveSlicer(0, (run) => frames.push(run));
    for (const side of [sliced, reference]) {
      dragSample(side.model, side.brushes, 2);
      side.model.rebuildLive();
      dragSample(side.model, side.brushes, 2);
    }
    let updated: THREE.Mesh[] | null = null;
    slicer.start(
      [sliced.model],
      () => true,
      (meshes) => (updated = meshes),
      true,
    );
    let steps = 1;
    while (frames.length > 0 && steps < 200) {
      frames.shift()?.();
      steps += 1;
    }
    reference.model.finalizeAfterInteractiveEdit();
    expect(steps).toBeGreaterThan(3);
    expect(getFaceTextureMapsLive(sliced.model.getResultMesh()).length).toBeGreaterThan(0);
    expect(updated).toEqual([sliced.model.getResultMeshForSync()]);
    expect(resultKeys(sliced.model)).toEqual(resultKeys(reference.model));
    expect(layoutOf(sliced.model)).toEqual(layoutOf(reference.model));
  });

  it('finishes a release compile and still reports it when drained', () => {
    const sliced = modelBuild();
    const reference = modelBuild();
    const frames: (() => void)[] = [];
    const slicer = new SolidLiveSlicer(0, (run) => frames.push(run));
    dragSample(sliced.model, sliced.brushes, 3);
    dragSample(reference.model, reference.brushes, 3);
    let isDone = false;
    slicer.start(
      [sliced.model],
      () => true,
      () => (isDone = true),
      true,
    );
    frames.shift()?.();
    slicer.drain();
    expect(isDone).toBe(true);
    expect(slicer.isRunning()).toBe(false);
    reference.model.finalizeAfterInteractiveEdit();
    expect(resultKeys(sliced.model)).toEqual(resultKeys(reference.model));
    expect(layoutOf(sliced.model)).toEqual(layoutOf(reference.model));
  });
});
