import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { markAsSolidCsgGroup } from '@/solid/model/solid_group.js';
import { buildBrushEditCage } from '@/edit/brush/brush_edit_cage.js';
import {
  componentTransformLocalToWorld,
  componentTransformWorldToLocal,
  ComponentTransformBrushVertex,
} from '@/edit/transform/component_transform_vertex.js';
import { groupTransformChains } from './group_transform_fixture.js';

/**
 * Builds a solid model whose single brush sits inside a nested group chain.
 *
 * @param chainName Name of the fixture chain.
 * @returns Model and brush instance.
 */
function createModelWithNestedBrush(chainName: string): {
  model: SolidModel;
  brush: ReturnType<SolidModel['addBoxBrush']>;
} {
  const chain = groupTransformChains().find((candidate) => candidate.name === chainName)!;
  const model = new SolidModel('GroupToolsSolid');
  const world = new THREE.Scene();
  world.add(model.root);
  let parent: THREE.Object3D = model.root;
  chain.poses.forEach((pose) => {
    const group = new THREE.Group();
    markAsSolidCsgGroup(group);
    group.position.set(...pose.position);
    group.rotation.set(...pose.rotation);
    group.scale.set(...pose.scale);
    parent.add(group);
    parent = group;
  });
  const brush = model.addBoxBrush(2, SolidOperation.Additive, parent, false);
  brush.mesh!.position.set(0.5, -1, 1.5);
  brush.mesh!.scale.set(3, 1, 2);
  brush.pullTransformFromMesh();
  return { model, brush };
}

describe('Vertex, edge and face tools inside transformed groups', () => {
  ['moved', 'three levels nested', 'rotation plus scale'].forEach((chainName) => {
    it(`draws the edit cage where the brush is (${chainName})`, () => {
      const { model, brush } = createModelWithNestedBrush(chainName);
      const cage = buildBrushEditCage(model, brush, 'target');
      brush.mesh!.updateWorldMatrix(true, false);
      brush.brush.vertices.forEach((vertex, index) => {
        const expected = vertex.clone().applyMatrix4(brush.mesh!.matrixWorld);
        expect(cage.worldPositions[index]!.distanceTo(expected)).toBeLessThan(1e-9);
      });
    });

    it(`maps component vertices to and from world through the groups (${chainName})`, () => {
      const { model, brush } = createModelWithNestedBrush(chainName);
      const local = brush.brush.vertices[0]!.clone();
      const vertex: ComponentTransformBrushVertex = {
        kind: 'brush',
        targetId: 'target',
        vertexIndex: 0,
        solidModel: model,
        brushId: brush.id,
        brush: brush.brush,
        mesh: brush.mesh,
        initialLocal: local.clone(),
      };
      brush.mesh!.updateWorldMatrix(true, false);
      const world = componentTransformLocalToWorld(vertex, local);
      expect(world.distanceTo(local.clone().applyMatrix4(brush.mesh!.matrixWorld))).toBeLessThan(1e-9);
      expect(componentTransformWorldToLocal(vertex, world).distanceTo(local)).toBeLessThan(1e-9);
    });
  });
});
