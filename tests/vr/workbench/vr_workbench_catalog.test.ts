import { describe, expect, it, vi } from 'vitest';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import type { MenuRegistration } from '@/ui/menu/menu_registry.js';
import { VR_POINTER_NO_MODIFIERS } from '@/vr/pointer/vr_pointer_events.js';
import {
  VR_WORKBENCH_LASER,
  VR_WORKBENCH_TOOLBAR,
  VR_WORKBENCH_TOOLS,
  VR_WORKBENCH_TOYS,
  vrWorkbenchCatalog,
  vrWorkbenchCategories,
  type VrWorkbenchCatalogHost,
} from '@/vr/workbench/vr_workbench_catalog.js';
import { vrWorkbenchCatalogMenus } from '@/vr/workbench/vr_workbench_catalog_menus.js';

/**
 * Builds a catalog host with spies.
 *
 * @returns Host and the fake editor.
 */
function catalogHost(): { host: VrWorkbenchCatalogHost; editor: Record<string, ReturnType<typeof vi.fn>> } {
  const editor = { userSwitchToTranslateTool: vi.fn(), useSingleUseEditKnifeTool: vi.fn() };
  const host: VrWorkbenchCatalogHost = {
    editor: () => editor as unknown as EditorWindow,
    toolbarClick: vi.fn(() => true),
    modifiers: { ...VR_POINTER_NO_MODIFIERS },
    keyboardToggle: vi.fn(),
    toySelect: vi.fn(),
  };
  return { host, editor };
}

describe('vrWorkbenchCatalogMenus', () => {
  it('lists runnable menu items with submenu paths and skips dialogs, hidden items and Collaborate', () => {
    const addCube = vi.fn();
    const menus: MenuRegistration[] = [
      {
        path: 'Add',
        agentRunnable: true,
        entries: () => [
          { label: 'Cube', onClick: addCube },
          { label: 'Import Model…', onClick: vi.fn() },
          { label: 'Hidden', onClick: vi.fn(), isVisible: () => false },
          { kind: 'submenu', label: 'Light', children: [{ label: 'Point', onClick: vi.fn(), isEnabled: () => false }] },
        ],
      },
      { path: 'Collaborate', agentRunnable: false, entries: () => [{ label: 'Host', onClick: vi.fn() }] },
    ];
    const tools = vrWorkbenchCatalogMenus(menus);
    expect(tools.map((tool) => tool.label)).toEqual(['Cube', 'Light: Point']);
    expect(tools.every((tool) => tool.category === 'Add' && tool.kind === 'action')).toBe(true);
    tools[0]?.run();
    expect(addCube).toHaveBeenCalledOnce();
    expect(tools[1]?.isEnabled()).toBe(false);
  });
});

describe('vrWorkbenchCatalog', () => {
  it('drives the editor modes, toolbar buttons, laser modifiers and toys', () => {
    const { host, editor } = catalogHost();
    const tools = vrWorkbenchCatalog(host);
    const find = (category: string, label: string) =>
      tools.find((tool) => tool.category === category && tool.label === label);
    find(VR_WORKBENCH_TOOLS, 'Move')?.run();
    find(VR_WORKBENCH_TOOLS, 'Knife')?.run();
    expect(editor['userSwitchToTranslateTool']).toHaveBeenCalledOnce();
    expect(editor['useSingleUseEditKnifeTool']).toHaveBeenCalledOnce();
    find(VR_WORKBENCH_TOOLBAR, 'Snap To Vertices')?.run();
    expect(host.toolbarClick).toHaveBeenCalledWith('Vertex');
    const shift = find(VR_WORKBENCH_LASER, 'Hold Shift');
    expect(shift?.isOn?.()).toBe(false);
    shift?.run();
    expect(host.modifiers.shiftKey).toBe(true);
    expect(shift?.isOn?.()).toBe(true);
    find(VR_WORKBENCH_TOYS, 'Keyboard')?.run();
    expect(host.keyboardToggle).toHaveBeenCalledOnce();
    const categories = vrWorkbenchCategories(tools);
    expect(categories[0]).toBe(VR_WORKBENCH_TOOLS);
    expect(categories.slice(-3)).toEqual([VR_WORKBENCH_TOOLBAR, VR_WORKBENCH_LASER, VR_WORKBENCH_TOYS]);
  });

  it('does nothing for a mode when no editor is up', () => {
    const { host } = catalogHost();
    host.editor = () => null;
    expect(() => vrWorkbenchCatalog(host)[0]?.run()).not.toThrow();
  });
});
