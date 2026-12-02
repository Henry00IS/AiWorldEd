import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  VR_WORKBENCH_COLOR_PALETTE,
  vrColorCommandBuild,
  vrColorOf,
  vrWorkbenchCatalogColors,
} from '@/vr/workbench/vr_workbench_colors.js';

/**
 * Builds a mesh with a colored material.
 *
 * @param colorHex Color.
 * @returns Mesh.
 */
function coloredMesh(colorHex: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color: colorHex }));
}

describe('vrWorkbenchColors', () => {
  it('colors the selected meshes and the meshes in a selected group as one undo step', () => {
    const cube = coloredMesh(0xffffff);
    const group = new THREE.Group();
    const inner = coloredMesh(0x00ff00);
    group.add(inner);
    const command = vrColorCommandBuild([cube, group], 0xff0000);
    command?.execute();
    expect((cube.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xff0000);
    expect((inner.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xff0000);
    command?.undo();
    expect((inner.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0x00ff00);
    expect(vrColorOf([cube])).toBe(0xffffff);
  });

  it('builds nothing when the color would not change or nothing is selected', () => {
    expect(vrColorCommandBuild([coloredMesh(0x123456)], 0x123456)).toBeNull();
    expect(vrColorCommandBuild([], 0x123456)).toBeNull();
    expect(vrColorOf([])).toBeNull();
  });

  it('lists the palette and lights the selection color', () => {
    const colorApply = vi.fn();
    const tools = vrWorkbenchCatalogColors({ colorApply, colorCurrent: () => 0xffffff });
    expect(tools).toHaveLength(VR_WORKBENCH_COLOR_PALETTE.length);
    expect(tools[0]?.isOn?.()).toBe(true);
    tools[4]?.run();
    expect(colorApply).toHaveBeenCalledWith(VR_WORKBENCH_COLOR_PALETTE[4]?.[1]);
    expect(vrWorkbenchCatalogColors({})).toEqual([]);
  });
});

describe('vrWorkbenchColors swatches', () => {
  it('gives each color tile its color bar', () => {
    const tools = vrWorkbenchCatalogColors({ colorApply: vi.fn() });
    expect(tools.find((tool) => tool.label === 'Red')?.swatch).toBe('#d64541');
  });
});
