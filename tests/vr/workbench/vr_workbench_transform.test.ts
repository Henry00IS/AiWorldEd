import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  vrTransformCommandBuild,
  vrTransformIsScale,
  vrWorkbenchCatalogTransform,
} from '@/vr/workbench/vr_workbench_transform.js';

describe('vrWorkbenchTransform', () => {
  it('turns objects a quarter about the world up axis and undoes it', () => {
    const object = new THREE.Object3D();
    const command = vrTransformCommandBuild([object], 'turn_left');
    command?.execute();
    expect(object.rotation.y).toBeCloseTo(Math.PI / 2);
    command?.undo();
    expect(object.rotation.y).toBeCloseTo(0);
  });

  it('resets rotation and scales relative to each object', () => {
    const a = new THREE.Object3D();
    const b = new THREE.Object3D();
    a.rotation.set(0.3, 0.2, 0.1);
    b.scale.set(1, 2, 3);
    vrTransformCommandBuild([a], 'rotation_reset')?.execute();
    expect(a.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0);
    vrTransformCommandBuild([b], 'scale_double')?.execute();
    expect(b.scale.toArray()).toEqual([2, 4, 6]);
    vrTransformCommandBuild([b], 'scale_reset')?.execute();
    expect(b.scale.toArray()).toEqual([1, 1, 1]);
    expect(vrTransformIsScale('scale_half')).toBe(true);
    expect(vrTransformIsScale('roll_right')).toBe(false);
  });

  it('builds nothing without a selection and runs edits from tiles', () => {
    expect(vrTransformCommandBuild([], 'turn_right')).toBeNull();
    const transformApply = vi.fn();
    const tools = vrWorkbenchCatalogTransform({ transformApply });
    tools.find((tool) => tool.label === 'Scale ×½')?.run();
    expect(transformApply).toHaveBeenCalledWith('scale_half');
    expect(vrWorkbenchCatalogTransform({})).toEqual([]);
  });
});
