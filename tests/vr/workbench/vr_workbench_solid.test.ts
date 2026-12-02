import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { vrBakeableGenerators, vrWorkbenchCatalogSolid } from '@/vr/workbench/vr_workbench_solid.js';

describe('vrWorkbenchSolid', () => {
  it('finds only shape generators among the selection', () => {
    const generator = ModifierVolume.create({ role: 'generator' });
    const modifier = ModifierVolume.create({});
    const plain = new THREE.Mesh();
    expect(vrBakeableGenerators([generator, modifier, plain])).toEqual([generator]);
  });

  it('moves brushes in the CSG order and converts shapes from tiles', () => {
    const host = { brushOrderSet: vi.fn(), generatorBake: vi.fn() };
    const tools = vrWorkbenchCatalogSolid(host, 'Shapes');
    tools.forEach((tool) => tool.run());
    expect(host.brushOrderSet.mock.calls).toEqual([['first'], ['last']]);
    expect(host.generatorBake).toHaveBeenCalledOnce();
    expect(vrWorkbenchCatalogSolid({}, 'Shapes')).toEqual([]);
  });
});
