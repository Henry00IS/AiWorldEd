import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  VR_WORKBENCH_INSPECTOR,
  vrTransformFieldCommandBuild,
  vrTransformFieldRead,
  vrTransformNumpadField,
  vrWorkbenchCatalogInspector,
} from '@/vr/workbench/vr_workbench_inspector.js';

describe('vrWorkbenchInspector', () => {
  it('reads and writes one axis as one undo step, rotation in degrees', () => {
    const a = new THREE.Mesh();
    const b = new THREE.Mesh();
    b.position.set(1, 2, 3);
    const move = vrTransformFieldCommandBuild([a, b], { kind: 'position', axis: 'y' }, 5);
    move?.execute();
    expect([a.position.toArray(), b.position.toArray()]).toEqual([
      [0, 5, 0],
      [1, 5, 3],
    ]);
    move?.undo();
    expect(b.position.y).toBe(2);
    vrTransformFieldCommandBuild([a], { kind: 'rotation', axis: 'z' }, 90)?.execute();
    expect(vrTransformFieldRead(a, { kind: 'rotation', axis: 'z' })).toBeCloseTo(90);
    vrTransformFieldCommandBuild([a], { kind: 'scale', axis: 'x' }, 2)?.execute();
    expect(a.scale.x).toBe(2);
    expect(vrTransformFieldCommandBuild([a], { kind: 'scale', axis: 'x' }, 2)).toBeNull();
  });

  it('nudges each kind by its own snap step', () => {
    const host = {
      transformFieldRead: () => 1,
      transformFieldSet: vi.fn(),
      snapSteps: () => ({ move: 0.5, rotate: 15, scale: 0.1 }),
    };
    const steps = (['position', 'rotation', 'scale'] as const).map((kind) =>
      vrTransformNumpadField(host, { kind, axis: 'x' }),
    );
    expect(steps.map((field) => field?.step())).toEqual([0.5, 15, 0.1]);
    expect(steps.map((field) => field?.unit)).toEqual([undefined, '°', undefined]);
    steps[0]?.commit(3);
    expect(host.transformFieldSet).toHaveBeenCalledWith({ kind: 'position', axis: 'x' }, 3);
  });

  it('shows nine field tiles that open the pad and light while it types into them', () => {
    let open: string | null = null;
    const host = {
      transformFieldRead: () => 1.25,
      transformFieldSet: vi.fn(),
      numpadOpen: vi.fn((field: { key: string }) => (open = field.key)),
      numpadFieldKey: () => open,
    };
    const tools = vrWorkbenchCatalogInspector(host);
    expect(tools).toHaveLength(9);
    expect(tools.every((tool) => tool.category === VR_WORKBENCH_INSPECTOR && tool.kind === 'toggle')).toBe(true);
    expect(tools[0]?.label).toBe('Position X: 1.25');
    expect(tools[3]?.label).toBe('Rotation X: 1.25°');
    tools[4]?.run();
    expect(tools[4]?.isOn?.()).toBe(true);
    expect(tools[0]?.isOn?.()).toBe(false);
    expect(vrWorkbenchCatalogInspector({})).toEqual([]);
  });
});
