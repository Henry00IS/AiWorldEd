import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CommandStack } from '@/commands/command_stack.js';
import { CommandObjectModelTransfer } from '@/outliner/commands/command_object_model_transfer.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidModelCodec } from '@/solid/io/solid_model_codec.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import {
  fixtureModelRebuildFull,
  fixtureModelTransferScene,
  fixtureResultTriangles,
  fixtureWorldMatrix,
} from './fixture_model_transfer.js';

/**
 * Expects two matrices to match within float tolerance.
 *
 * @param actual Actual matrix elements.
 * @param expected Expected matrix elements.
 */
function expectMatrixClose(actual: number[], expected: number[]): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index] ?? NaN, 6));
}

/**
 * Compiles a solid natively from its own saved form, the way loading a level
 * builds it, and returns its result triangles.
 *
 * @param model Solid to rebuild natively.
 * @returns Sorted triangle keys of the natively built copy.
 */
function nativeTriangles(model: SolidModel): string[] {
  return fixtureResultTriangles(SolidModelCodec.decode(SolidModelCodec.encode(model), 'Native Copy'));
}

/**
 * Undoes like the editor does: the command, then the history refresh.
 *
 * @param stack Undo stack.
 * @param world Scene world.
 * @param direction Undo or redo.
 */
function history(stack: CommandStack, world: THREE.Object3D, direction: 'undo' | 'redo'): void {
  if (direction === 'undo') stack.undo();
  else stack.redo();
  SolidModel.refreshAfterHistoryChange(world);
}

describe('CommandObjectModelTransfer', () => {
  it('moves a brush to another solid, keeping its world placement, id, operation and surfaces', () => {
    const scene = fixtureModelTransferScene();
    const mesh = scene.mover.mesh!;
    const worldBefore = fixtureWorldMatrix(mesh);
    const surfacesBefore = JSON.stringify(SolidModelCodec.brushEncode(scene.mover).faceSurfaces ?? null);
    new CommandObjectModelTransfer([{ object: mesh, newParent: scene.target.root, insertBefore: null }]).execute();
    expect(mesh.parent).toBe(scene.target.root);
    expect(scene.source.findBrushByMesh(mesh)).toBeUndefined();
    const adopted = scene.target.findBrushByMesh(mesh);
    expect(adopted).toBe(scene.mover);
    expect(adopted?.operation).toBe(SolidOperation.Additive);
    expect(JSON.stringify(SolidModelCodec.brushEncode(scene.mover).faceSurfaces ?? null)).toBe(surfacesBefore);
    expectMatrixClose(fixtureWorldMatrix(mesh), worldBefore);
    expect(scene.mover.position.distanceTo(mesh.position)).toBe(0);
  });

  it('moves a CSG group subtree with its children and their world placement', () => {
    const scene = fixtureModelTransferScene();
    const childMesh = scene.groupChild.mesh!;
    const groupWorld = fixtureWorldMatrix(scene.group);
    const childWorld = fixtureWorldMatrix(childMesh);
    new CommandObjectModelTransfer([
      { object: scene.group, newParent: scene.target.root, insertBefore: null },
    ]).execute();
    expect(scene.group.parent).toBe(scene.target.root);
    expect(childMesh.parent).toBe(scene.group);
    expect(scene.target.findBrushByMesh(childMesh)).toBe(scene.groupChild);
    expect(scene.source.findBrushByMesh(childMesh)).toBeUndefined();
    expectMatrixClose(fixtureWorldMatrix(scene.group), groupWorld);
    expectMatrixClose(fixtureWorldMatrix(childMesh), childWorld);
  });

  it('produces the same result as building the moved content natively in both solids', () => {
    const scene = fixtureModelTransferScene();
    const moves = [
      { object: scene.mover.mesh!, newParent: scene.target.root, insertBefore: null },
      { object: scene.group, newParent: scene.target.root, insertBefore: null },
    ];
    new CommandObjectModelTransfer(moves).execute();
    const targetPartial = fixtureResultTriangles(scene.target);
    const sourcePartial = fixtureResultTriangles(scene.source);
    expect(targetPartial).toEqual(nativeTriangles(scene.target));
    expect(sourcePartial).toEqual(nativeTriangles(scene.source));
    fixtureModelRebuildFull(scene.target);
    fixtureModelRebuildFull(scene.source);
    expect(fixtureResultTriangles(scene.target)).toEqual(targetPartial);
    expect(fixtureResultTriangles(scene.source)).toEqual(sourcePartial);
  });

  it('recompiles only the two solids involved, the receiving one partially', () => {
    const scene = fixtureModelTransferScene();
    const bystanderGeometry = scene.bystander.getResultMesh().geometry;
    const bystanderStats = scene.bystander.getCompilerStatsForTesting();
    new CommandObjectModelTransfer([
      { object: scene.mover.mesh!, newParent: scene.target.root, insertBefore: null },
    ]).execute();
    expect(scene.bystander.getResultMesh().geometry).toBe(bystanderGeometry);
    expect(scene.bystander.getCompilerStatsForTesting()).toEqual(bystanderStats);
    for (const model of [scene.source, scene.target]) {
      const stats = model.getCompilerStatsForTesting();
      expect(stats.fullRebuild).toBe(false);
      expect(stats.reusedBrushCount).toBeGreaterThan(0);
    }
  });

  it('round-trips through undo and redo with identical geometry in both solids', () => {
    const scene = fixtureModelTransferScene();
    const stack = new CommandStack(16);
    const before = { source: fixtureResultTriangles(scene.source), target: fixtureResultTriangles(scene.target) };
    const moverWorld = fixtureWorldMatrix(scene.mover.mesh!);
    const sourceOrder = scene.source.getBrushes().map((brush) => brush.id);
    stack.push(
      new CommandObjectModelTransfer([
        { object: scene.group, newParent: scene.target.root, insertBefore: null },
        { object: scene.mover.mesh!, newParent: scene.target.root, insertBefore: null },
      ]),
    );
    const after = { source: fixtureResultTriangles(scene.source), target: fixtureResultTriangles(scene.target) };
    expect(after.target).not.toEqual(before.target);
    history(stack, scene.world, 'undo');
    expect(scene.source.getBrushes().map((brush) => brush.id)).toEqual(sourceOrder);
    expect(scene.target.findBrushByMesh(scene.mover.mesh!)).toBeUndefined();
    expect(fixtureResultTriangles(scene.source)).toEqual(before.source);
    expect(fixtureResultTriangles(scene.target)).toEqual(before.target);
    expectMatrixClose(fixtureWorldMatrix(scene.mover.mesh!), moverWorld);
    history(stack, scene.world, 'redo');
    expect(fixtureResultTriangles(scene.source)).toEqual(after.source);
    expect(fixtureResultTriangles(scene.target)).toEqual(after.target);
    expectMatrixClose(fixtureWorldMatrix(scene.mover.mesh!), moverWorld);
  });

  it('places a moved brush before a chosen sibling so it joins the CSG order there', () => {
    const scene = fixtureModelTransferScene();
    const first = scene.target.getBrushes()[0]!.mesh!;
    new CommandObjectModelTransfer([
      { object: scene.mover.mesh!, newParent: scene.target.root, insertBefore: first },
    ]).execute();
    expect(scene.target.getBrushes()[0]).toBe(scene.mover);
    expect(fixtureResultTriangles(scene.target)).toEqual(nativeTriangles(scene.target));
  });

  it('reports whether a move crosses solid models', () => {
    const scene = fixtureModelTransferScene();
    const mesh = scene.mover.mesh!;
    expect(
      CommandObjectModelTransfer.crossesModels({ object: mesh, newParent: scene.target.root, insertBefore: null }),
    ).toBe(true);
    expect(CommandObjectModelTransfer.crossesModels({ object: mesh, newParent: scene.group, insertBefore: null })).toBe(
      false,
    );
    expect(CommandObjectModelTransfer.crossesModels({ object: mesh, newParent: scene.world, insertBefore: null })).toBe(
      false,
    );
  });
});
