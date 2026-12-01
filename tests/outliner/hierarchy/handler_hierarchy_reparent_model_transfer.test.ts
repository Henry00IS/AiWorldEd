import { describe, expect, it } from 'vitest';
import { CommandStack } from '@/commands/command_stack.js';
import { HandlerHierarchyReparent } from '@/outliner/hierarchy/handler_hierarchy_reparent.js';
import { hierarchyMoveSolidAllowed } from '@/outliner/hierarchy/hierarchy_move_solid_rules.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { markAsSolidCsgGroup } from '@/solid/model/solid_group.js';
import * as THREE from 'three';
import {
  fixtureModelTransferScene,
  fixtureResultTriangles,
  fixtureWorldMatrix,
} from '../commands/fixture_model_transfer.js';

/**
 * Builds the transfer scene with an outliner reparent handler and its status
 * messages.
 *
 * @returns Scene, undo stack, handler and status log.
 */
function sceneWithHandler() {
  const scene = fixtureModelTransferScene();
  const stack = new CommandStack(32);
  const handler = new HandlerHierarchyReparent(scene.world, stack);
  const status: string[] = [];
  handler.setShowStatus((message) => status.push(message));
  return { ...scene, stack, handler, status };
}

describe('outliner moves between solid models', () => {
  it('allows brushes, CSG groups and generators to enter any solid tree but not the world', () => {
    const scene = fixtureModelTransferScene();
    const targetGroup = new THREE.Group();
    markAsSolidCsgGroup(targetGroup, SolidOperation.Additive);
    scene.target.root.add(targetGroup);
    expect(hierarchyMoveSolidAllowed(scene.mover.mesh!, scene.target.root)).toBe(true);
    expect(hierarchyMoveSolidAllowed(scene.mover.mesh!, targetGroup)).toBe(true);
    expect(hierarchyMoveSolidAllowed(scene.group, scene.target.root)).toBe(true);
    expect(hierarchyMoveSolidAllowed(scene.mover.mesh!, scene.world)).toBe(false);
    expect(hierarchyMoveSolidAllowed(scene.group, scene.world)).toBe(false);
    expect(hierarchyMoveSolidAllowed(scene.group, scene.group)).toBe(false);
  });

  it('drops a brush into another solid with one undo entry, naming the receiving solid', () => {
    const { world, source, target, mover, stack, handler, status } = sceneWithHandler();
    const mesh = mover.mesh!;
    const before = fixtureResultTriangles(target);
    const worldBefore = fixtureWorldMatrix(mesh);
    handler.reparentFromDrop(mesh, target.root, 'into');
    expect(mesh.parent).toBe(target.root);
    expect(target.findBrushByMesh(mesh)).toBe(mover);
    expect(source.findBrushByMesh(mesh)).toBeUndefined();
    expect(status.at(-1)).toBe(`Moved ${mesh.name} to ${target.root.name}`);
    fixtureWorldMatrix(mesh).forEach((value, index) => expect(value).toBeCloseTo(worldBefore[index] ?? NaN, 6));
    stack.undo();
    SolidModel.refreshAfterHistoryChange(world);
    expect(source.findBrushByMesh(mesh)).toBe(mover);
    expect(fixtureResultTriangles(target)).toEqual(before);
    expect(stack.canUndo()).toBe(false);
  });

  it('drops a brush right before a brush of another solid', () => {
    const { target, mover, handler } = sceneWithHandler();
    const first = target.getBrushes()[0]!.mesh!;
    handler.reparentFromDrop(mover.mesh!, first, 'before');
    expect(mover.mesh!.parent).toBe(target.root);
    expect(target.getBrushes()[0]).toBe(mover);
  });

  it('moves a multi-selection from two solids into one solid in scene order', () => {
    const { source, target, bystander, mover, group, handler } = sceneWithHandler();
    const local = bystander.getBrushes()[0]!.mesh!;
    handler.reparentFromDrop([group, local, mover.mesh!], target.root, 'into');
    expect([mover.mesh!.parent, group.parent, local.parent]).toEqual([target.root, target.root, target.root]);
    expect(bystander.getBrushCount()).toBe(0);
    expect(source.getBrushes().every((brush) => brush.mesh?.parent !== target.root)).toBe(true);
    const order = target.root.children.filter((child) => child === mover.mesh || child === group || child === local);
    expect(order).toEqual([mover.mesh, group, local]);
  });
});
