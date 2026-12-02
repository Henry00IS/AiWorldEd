import { describe, expect, it, vi } from 'vitest';
import {
  VR_WORKBENCH_QUICK,
  VR_WORKBENCH_SHAPES,
  VR_WORKBENCH_SHORTCUTS,
  VR_WORKBENCH_TEXTURES,
  VR_WORKBENCH_VIEW,
  vrWorkbenchCatalogEdit,
  vrWorkbenchCatalogQuick,
  type VrWorkbenchEditHost,
} from '@/vr/workbench/vr_workbench_catalog_edit.js';

/**
 * Builds an editing host with every hook mocked.
 *
 * @returns Host.
 */
function editHost(): Required<VrWorkbenchEditHost> {
  return {
    shortcutRun: vi.fn(() => true),
    brushAdd: vi.fn(),
    generatorAdd: vi.fn(),
    textures: () => [
      { id: 'checker', name: 'Checker' },
      { id: 'brick', name: 'Brick', previewUrl: 'blob:brick' },
    ],
    textureApply: vi.fn(),
    textureCurrent: () => 'brick',
    colorApply: vi.fn(),
    colorCurrent: () => null,
    brushOrderSet: vi.fn(),
    generatorBake: vi.fn(),
    invertedWorldIsOn: () => false,
    invertedWorldSet: vi.fn(),
    transformApply: vi.fn(),
    modifierEdit: vi.fn(),
    modifierStack: () => null,
    modifierCard: { id: null },
    transformFieldRead: () => 1.5,
    transformFieldSet: vi.fn(),
    snapSteps: () => ({ move: 0.25, rotate: 15, scale: 0.1 }),
    numpadOpen: vi.fn(),
    numpadFieldKey: () => null,
    objectNameRead: () => 'Brush.424',
    objectRename: vi.fn(),
    textpadOpen: vi.fn(),
    textpadFieldKey: () => null,
    overlayToggle: vi.fn(),
    overlayIsOn: () => true,
  };
}

describe('vrWorkbenchCatalogEdit', () => {
  it('runs undo, duplicate and delete from the Quick tab', () => {
    const host = editHost();
    const quick = vrWorkbenchCatalogQuick(host);
    expect(quick.every((tool) => tool.category === VR_WORKBENCH_QUICK)).toBe(true);
    for (const label of ['Undo', 'Redo', 'Duplicate', 'Delete']) quick.find((tool) => tool.label === label)?.run();
    expect(host.shortcutRun).toHaveBeenNthCalledWith(1, 'undo');
    expect(host.shortcutRun).toHaveBeenNthCalledWith(2, 'redo');
    expect(host.shortcutRun).toHaveBeenNthCalledWith(3, 'duplicate');
    expect(host.shortcutRun).toHaveBeenNthCalledWith(4, 'delete_selected');
  });

  it('adds brushes and every shape generator', () => {
    const host = editHost();
    const shapes = vrWorkbenchCatalogEdit(host).filter((tool) => tool.category === VR_WORKBENCH_SHAPES);
    expect(shapes.length).toBeGreaterThan(10);
    shapes[0]?.run();
    shapes.find((tool) => tool.label === 'Path')?.run();
    shapes.find((tool) => tool.label === 'Convert Shape To Brushes')?.run();
    expect(host.brushAdd).toHaveBeenCalledWith('box');
    expect(host.generatorAdd).toHaveBeenCalledWith('path');
    expect(host.generatorBake).toHaveBeenCalledOnce();
  });

  it('applies textures and lights the current one', () => {
    const host = editHost();
    const textures = vrWorkbenchCatalogEdit(host).filter((tool) => tool.category === VR_WORKBENCH_TEXTURES);
    expect(textures.map((tool) => tool.label)).toEqual(['Checker', 'Brick']);
    expect(textures.map((tool) => tool.isOn?.())).toEqual([false, true]);
    expect(textures.map((tool) => tool.thumbnail !== undefined)).toEqual([false, true]);
    textures[0]?.run();
    expect(host.textureApply).toHaveBeenCalledWith('checker');
  });

  it('shows a disabled hint while the library is empty', () => {
    const textures = vrWorkbenchCatalogEdit({ ...editHost(), textures: () => [] }).filter(
      (tool) => tool.category === VR_WORKBENCH_TEXTURES,
    );
    expect(textures).toHaveLength(1);
    expect(textures[0]?.isEnabled()).toBe(false);
  });

  it('lists shortcut-only commands but no desktop dialogs', () => {
    const labels = vrWorkbenchCatalogEdit(editHost())
      .filter((tool) => tool.category === VR_WORKBENCH_SHORTCUTS)
      .map((tool) => tool.label);
    expect(labels).toContain('Extrude (E)');
    expect(labels.some((label) => /Load|Export/.test(label))).toBe(false);
  });

  it('puts the shading modes and the overlay toggles on the View tab', () => {
    const host = editHost();
    const view = vrWorkbenchCatalogEdit(host).filter((tool) => tool.category === VR_WORKBENCH_VIEW);
    view.find((tool) => tool.label === 'Shading: Wireframe')?.run();
    expect(host.shortcutRun).toHaveBeenCalledWith('shading_wireframe');
    const grid = view.find((tool) => tool.label === 'Surface Grid');
    grid?.run();
    expect(host.overlayToggle).toHaveBeenCalledWith('projected_grid');
    expect(grid?.kind).toBe('toggle');
    expect(grid?.isOn?.()).toBe(true);
  });

  it('leaves the tabs out without editor hooks', () => {
    expect(vrWorkbenchCatalogEdit({})).toEqual([]);
    expect(vrWorkbenchCatalogQuick({})).toEqual([]);
  });
});
