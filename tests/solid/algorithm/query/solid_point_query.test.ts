import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { pruneSolidCsgTree, SolidPointQuery } from '@/solid/algorithm/query/solid_point_query.js';
import { SolidCsgTree } from '@/solid/algorithm/compile/solid_csg_tree.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { addTestBrush, createTestSolidWorld } from '../../../audio/space/grid/audio_space_grid_test_world.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/**
 * Builds a solid world with a carved room, a pillar inside it, and a far room.
 *
 * @returns Test world.
 */
function createWorld(): ReturnType<typeof createTestSolidWorld> {
  const solid = createTestSolidWorld();
  addTestBrush(solid, at(0, 0, 0), at(6, 3, 6));
  addTestBrush(solid, at(2.5, 0, 2.5), at(3.5, 3, 3.5), SolidOperation.Additive);
  addTestBrush(solid, at(20, 0, 0), at(26, 3, 6));
  return solid;
}

describe('SolidPointQuery', () => {
  it('answers membership for carved air, a pillar and untouched solid', () => {
    const query = SolidPointQuery.create(createWorld().model, { compiledBrushesOnly: true });
    const all = new Set(query.prepared.map((_, index) => index));
    expect(query.isSolidAt(at(1, 1, 1), query.tree, all)).toBe(false);
    expect(query.isSolidAt(at(3, 1, 3), query.tree, all)).toBe(true);
    expect(query.isSolidAt(at(10, 1, 3), query.tree, all)).toBe(true);
    expect(query.isSolidAt(at(23, 1, 3), query.tree, all)).toBe(false);
  });

  it('gives the same answers with a tree pruned to a region', () => {
    const query = SolidPointQuery.create(createWorld().model, { compiledBrushesOnly: true });
    const region = new THREE.Box3(at(0, 0, 0), at(4, 4, 4));
    const relevant = query.collectRelevant(region, new Set<number>());
    const pruned = pruneSolidCsgTree(query.tree, relevant);
    const all = new Set(query.prepared.map((_, index) => index));
    expect(relevant.size).toBe(2);
    for (const point of [at(1, 1, 1), at(3, 1, 3), at(3.9, 2, 0.5), at(0.1, 3.9, 3.9)]) {
      expect(query.isSolidAt(point, pruned, relevant)).toBe(query.isSolidAt(point, query.tree, all));
    }
  });

  it('keeps intersecting nodes when pruning and skips hidden brushes for compiled queries', () => {
    const solid = createWorld();
    const hidden = addTestBrush(solid, at(8, 0, 0), at(12, 3, 4));
    if (hidden.mesh) hidden.mesh.visible = false;
    const query = SolidPointQuery.create(solid.model, { compiledBrushesOnly: true });
    expect(query.prepared).toHaveLength(3);
    const tree = new SolidCsgTree([{ kind: 'brush', preparedIndex: 0, operation: SolidOperation.Intersecting }]);
    expect(pruneSolidCsgTree(tree, new Set<number>()).roots).toHaveLength(1);
    expect(SolidPointQuery.create(solid.model, { compiledBrushesOnly: false }).prepared).toHaveLength(4);
  });
});
