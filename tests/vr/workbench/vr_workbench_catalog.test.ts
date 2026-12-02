import { describe, expect, it, vi } from 'vitest';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import type { MenuRegistration } from '@/ui/menu/menu_registry.js';
import { EditorComponentMode } from '@/types/editor_component_mode.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { VR_POINTER_NO_MODIFIERS } from '@/vr/pointer/vr_pointer_events.js';
import { VrComfortSettings } from '@/vr/comfort/vr_comfort_settings.js';
import {
  VR_WORKBENCH_COMFORT,
  VR_WORKBENCH_LASER,
  VR_WORKBENCH_TOOLBAR,
  VR_WORKBENCH_TOOLS,
  VR_WORKBENCH_TOYS,
  vrWorkbenchCatalog,
  vrWorkbenchCategories,
  vrWorkbenchTitleCase,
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
  it('lights the menu choice the desktop checks, by its live label', () => {
    let mode = 'Object';
    const menus: MenuRegistration[] = [
      {
        path: 'Mode',
        agentRunnable: true,
        entries: () => [
          {
            label: 'Object Mode',
            labelLive: () => `${mode === 'Object' ? '\u2713 ' : ''}Object Mode`,
            onClick: vi.fn(),
          },
          { label: 'Edit Mode', labelLive: () => `${mode === 'Edit' ? '\u2713 ' : ''}Edit Mode`, onClick: vi.fn() },
        ],
      },
    ];
    const [object, edit] = vrWorkbenchCatalogMenus(menus);
    expect([object?.label, edit?.label]).toEqual(['Object Mode', 'Edit Mode']);
    expect([object?.isOn?.(), edit?.isOn?.()]).toEqual([true, false]);
    mode = 'Edit';
    expect([object?.isOn?.(), edit?.isOn?.()]).toEqual([false, true]);
  });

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

describe('vrWorkbenchCatalogMenus check marks', () => {
  it('Drops the check mark of the current choice so names stay the same', () => {
    const menus: MenuRegistration[] = [
      {
        path: 'Mode',
        agentRunnable: true,
        entries: () => [
          { label: '\u2713 Object Mode', onClick: vi.fn() },
          { label: 'Edit Mode', onClick: vi.fn() },
        ],
      },
    ];
    expect(vrWorkbenchCatalogMenus(menus).map((tool) => tool.label)).toEqual(['Object Mode', 'Edit Mode']);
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

  it('lights lit toolbar toggles, the picked toy and the keyboard while out, in title case', () => {
    const lit = new Set(['Pos Lock', 'Global']);
    let held: 'tennis' | 'soccer' | 'plane' | null = null;
    let isOut = false;
    const { host } = catalogHost();
    const tools = vrWorkbenchCatalog({
      ...host,
      toolbarIsOn: (title) => lit.has(title),
      toyHeld: () => held,
      keyboardIsOut: () => isOut,
    });
    const on = (label: string): boolean | undefined => tools.find((tool) => tool.label === label)?.isOn?.();
    expect([on('Pos Lock'), on('Stretch Lock'), on('Gizmo Axes: Global'), on('Undo')]).toEqual([
      true,
      false,
      true,
      undefined,
    ]);
    expect([on('Grip Takes: Tennis Ball'), on('Grip Takes: Soccer Ball'), on('Keyboard')]).toEqual([
      true,
      false,
      false,
    ]);
    held = 'soccer';
    isOut = true;
    expect([on('Grip Takes: Tennis Ball'), on('Grip Takes: Soccer Ball'), on('Keyboard')]).toEqual([false, true, true]);
    expect(vrWorkbenchTitleCase('Paper plane')).toBe('Paper Plane');
  });

  it('switches the comfort vignette from a Comfort tile at the end of the bench, only with comfort settings', () => {
    const { host } = catalogHost();
    expect(vrWorkbenchCategories(vrWorkbenchCatalog(host))).not.toContain(VR_WORKBENCH_COMFORT);
    const comfort = new VrComfortSettings(null);
    const tools = vrWorkbenchCatalog({ ...host, comfort });
    const vignette = tools.find((tool) => tool.category === VR_WORKBENCH_COMFORT);
    expect(vignette?.label).toBe('Comfort Vignette');
    expect(vignette?.isOn?.()).toBe(false);
    vignette?.run();
    expect(comfort.isVignetteOn()).toBe(true);
    expect(vignette?.isOn?.()).toBe(true);
    expect(vrWorkbenchCategories(tools).at(-1)).toBe(VR_WORKBENCH_COMFORT);
  });

  it('Enters Edit Mode, picks faces and takes the selection tool for Edit Faces', () => {
    const { host, editor } = catalogHost();
    const calls: string[] = [];
    editor['userSwitchToEditSelectTool'] = vi.fn(() => calls.push('select'));
    host.editModeEnter = () => calls.push('edit');
    host.componentModeSet = (mode) => calls.push(mode);
    const tools = vrWorkbenchCatalog(host);
    tools.find((tool) => tool.category === VR_WORKBENCH_TOOLS && tool.label === 'Edit Faces')?.run();
    expect(calls).toEqual(['edit', EditorComponentMode.FACE, 'select']);
    expect(tools.some((tool) => tool.label === 'Edit Vertices')).toBe(true);
    expect(tools.some((tool) => tool.label === 'Edit Edges')).toBe(true);
  });

  it('Sets the selected solid brushes to subtract', () => {
    const { host } = catalogHost();
    host.brushOperationSet = vi.fn();
    vrWorkbenchCatalog(host)
      .find((tool) => tool.label === 'Brush: Subtract')
      ?.run();
    expect(host.brushOperationSet).toHaveBeenCalledWith(SolidOperation.Subtractive);
  });

  it('sets selected groups to pass-through', () => {
    const { host } = catalogHost();
    host.brushOperationSet = vi.fn();
    vrWorkbenchCatalog(host)
      .find((tool) => tool.label === 'Group: Pass-Through')
      ?.run();
    expect(host.brushOperationSet).toHaveBeenCalledWith(SolidOperation.PassThrough);
  });

  it('places and clears the play spawn from the Toys tab', () => {
    const { host } = catalogHost();
    let isSet = false;
    host.playSpawnHere = vi.fn(() => (isSet = true));
    host.playSpawnClear = vi.fn(() => (isSet = false));
    host.playSpawnIsSet = () => isSet;
    const tools = vrWorkbenchCatalog(host);
    const here = tools.find((tool) => tool.label === 'Play Spawn: Where I Stand');
    here?.run();
    expect(here?.isOn?.()).toBe(true);
    tools.find((tool) => tool.label === 'Play Spawn: Clear')?.run();
    expect(here?.isOn?.()).toBe(false);
  });

  it('does nothing for a mode when no editor is up', () => {
    const { host } = catalogHost();
    host.editor = () => null;
    expect(() => vrWorkbenchCatalog(host)[0]?.run()).not.toThrow();
  });
});
