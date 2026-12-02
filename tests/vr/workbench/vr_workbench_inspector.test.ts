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

  it('lays out one row of four per part, field tiles opening the pad and lit while it types into them', () => {
    let open: string | null = null;
    const host = {
      transformFieldRead: () => 1.25,
      transformFieldSet: vi.fn(),
      numpadOpen: vi.fn((field: { key: string }) => (open = field.key)),
      numpadFieldKey: () => open,
    };
    const tools = vrWorkbenchCatalogInspector(host);
    expect(tools.map((tool) => tool.label)).toEqual([
      'Pos X: 1.25',
      'Pos Y: 1.25',
      'Pos Z: 1.25',
      'Reset Pos',
      'Rot X: 1.25°',
      'Rot Y: 1.25°',
      'Rot Z: 1.25°',
      'Reset Rot',
      'Scale X: 1.25',
      'Scale Y: 1.25',
      'Scale Z: 1.25',
      'Scale All: 1.25',
    ]);
    expect(tools.every((tool) => tool.category === VR_WORKBENCH_INSPECTOR)).toBe(true);
    tools[5]?.run();
    expect(tools[5]?.isOn?.()).toBe(true);
    expect(tools[0]?.isOn?.()).toBe(false);
    tools[7]?.run();
    expect(host.transformFieldSet).toHaveBeenCalledWith({ kind: 'rotation', axis: 'xyz' }, 0);
    expect(vrWorkbenchCatalogInspector({})).toEqual([]);
  });

  it('writes every axis of an all-axes field as one undo step', () => {
    const a = new THREE.Object3D();
    a.scale.set(1, 2, 3);
    a.rotation.set(0.3, 0.2, 0.1);
    const scale = vrTransformFieldCommandBuild([a], { kind: 'scale', axis: 'xyz' }, 2);
    scale?.execute();
    expect(a.scale.toArray()).toEqual([2, 2, 2]);
    expect(vrTransformFieldCommandBuild([a], { kind: 'scale', axis: 'xyz' }, 2)).toBeNull();
    vrTransformFieldCommandBuild([a], { kind: 'rotation', axis: 'xyz' }, 0)?.execute();
    expect([a.rotation.x, a.rotation.y, a.rotation.z]).toEqual([0, 0, 0]);
    scale?.undo();
    expect(a.scale.toArray()).toEqual([1, 2, 3]);
  });
});
