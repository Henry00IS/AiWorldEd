import { describe, expect, it, vi } from 'vitest';
import { ViewportPaneLayout } from '@/layout/viewport/viewport_pane_layout.js';
import { ViewportRegistry } from '@/layout/viewport/viewport_registry.js';
import { AreaPanelRegistry } from '@/layout/panel/area_panel_registry.js';
import { DEFAULT_AREA_IDS, createLayoutWithPanelColumn, createQuadLayout } from '@/layout/area/area_layout_presets.js';
import { AreaPanelKind } from '@/layout/area/area_pane_kind.js';
import { ViewportKind } from '@/viewports/core/viewport_kind.js';
import type { ViewportEditor } from '@/viewports/core/viewport_editor.js';
import {
  onViewportKindChange,
  toggleMaximizeForPane,
  wirePanelPaneToolbar,
  type LayoutViewportChromeHost,
} from '@/layout/setup/layout_viewport_chrome.js';

const VIEW_IDS = [DEFAULT_AREA_IDS.top, DEFAULT_AREA_IDS.front, DEFAULT_AREA_IDS.side, DEFAULT_AREA_IDS.perspective];
const VIEW_KINDS = [ViewportKind.TOP, ViewportKind.FRONT, ViewportKind.SIDE, ViewportKind.PERSPECTIVE];

/**
 * Creates a viewport stub with toolbar hooks.
 *
 * @param kind Viewport kind.
 * @returns Stub viewport.
 */
function viewportStub(kind: ViewportKind): ViewportEditor {
  return {
    getViewportKind: () => kind,
    setViewportKind: () => undefined,
    setName: () => undefined,
    dispose: () => undefined,
    getIsDisposed: () => false,
    getViewportToolbar: () => ({ setMaximized: () => undefined }),
  } as unknown as ViewportEditor;
}

/**
 * Builds a quad of 3D views with the Outliner and Inspector column.
 *
 * @returns Host, registries and the replace spy.
 */
function createHost(): {
  host: LayoutViewportChromeHost;
  registry: ViewportRegistry;
  panels: AreaPanelRegistry;
  replaceAreaPaneKind: ReturnType<typeof vi.fn>;
  layer: HTMLElement;
} {
  const layer = document.body.appendChild(document.createElement('div'));
  Object.defineProperty(layer, 'clientWidth', { value: 1000, configurable: true });
  Object.defineProperty(layer, 'clientHeight', { value: 600, configurable: true });
  const panels = new AreaPanelRegistry();
  const layout = new ViewportPaneLayout(layer, [], panels);
  const controller = layout.getAreaLayoutController();
  controller.setRoot(createLayoutWithPanelColumn(createQuadLayout()));
  const registry = new ViewportRegistry((kind) => viewportStub(kind));
  registry.setFactoryDependencies({ inputManager: {} as never, sharedScene: {} as never, surface: {} as never });
  const container = (id: string) => layer.querySelector<HTMLElement>(`[data-area-id="${id}"]`) ?? layer;
  VIEW_IDS.forEach((id, index) => registry.addPaneWithKind(id, container(id), VIEW_KINDS[index]!));
  panels.addPane(DEFAULT_AREA_IDS.outliner, container(DEFAULT_AREA_IDS.outliner), AreaPanelKind.OUTLINER);
  panels.addPane(DEFAULT_AREA_IDS.inspector, container(DEFAULT_AREA_IDS.inspector), AreaPanelKind.INSPECTOR);
  const replaceAreaPaneKind = vi.fn();
  const host = { viewportRegistry: registry, viewportPaneLayout: layout, resizeAll: vi.fn(), replaceAreaPaneKind };
  return { host: host as unknown as LayoutViewportChromeHost, registry, panels, replaceAreaPaneKind, layer };
}

describe('panel panes in the viewport chrome', () => {
  it('renders no 3D view while an Outliner is maximized and restores them after', () => {
    const { host, registry, panels, layer } = createHost();
    expect(registry.getActiveViewports()).toHaveLength(4);
    toggleMaximizeForPane(host, DEFAULT_AREA_IDS.outliner);
    expect(registry.getActiveViewports()).toHaveLength(0);
    const outliner = panels.getPaneById(DEFAULT_AREA_IDS.outliner)!;
    expect(outliner.getToolbar().getMaximizeButton().getAttribute('aria-pressed')).toBe('true');
    toggleMaximizeForPane(host, DEFAULT_AREA_IDS.outliner);
    expect(registry.getActiveViewports()).toHaveLength(4);
    expect(outliner.getToolbar().getMaximizeButton().getAttribute('aria-pressed')).toBe('false');
    layer.remove();
  });

  it('clears the panel maximize state when a 3D view is maximized', () => {
    const { host, panels, layer } = createHost();
    toggleMaximizeForPane(host, DEFAULT_AREA_IDS.front);
    panels.getPanes().forEach((pane) => {
      expect(pane.getToolbar().getMaximizeButton().getAttribute('aria-pressed')).toBe('false');
    });
    layer.remove();
  });

  it('maximizes from the panel title bar button', () => {
    const { host, registry, panels, layer } = createHost();
    const inspector = panels.getPaneById(DEFAULT_AREA_IDS.inspector)!;
    wirePanelPaneToolbar(host, inspector);
    inspector.getToolbar().getMaximizeButton().click();
    expect(host.viewportPaneLayout.getAreaLayoutController().getMaximizedAreaId()).toBe(DEFAULT_AREA_IDS.inspector);
    expect(registry.getActiveViewports()).toHaveLength(0);
    layer.remove();
  });

  it('shows the maximized state on a panel title bar wired while maximized', () => {
    const { host, panels, layer } = createHost();
    toggleMaximizeForPane(host, DEFAULT_AREA_IDS.outliner);
    const outliner = panels.getPaneById(DEFAULT_AREA_IDS.outliner)!;
    outliner.getToolbar().setMaximized(false);
    wirePanelPaneToolbar(host, outliner);
    expect(outliner.getToolbar().getMaximizeButton().getAttribute('aria-pressed')).toBe('true');
    layer.remove();
  });

  it('rebuilds a 3D view as a panel', () => {
    const { host, registry, replaceAreaPaneKind, layer } = createHost();
    const replaceKind = vi.spyOn(registry, 'replaceKind');
    onViewportKindChange(host, DEFAULT_AREA_IDS.top, AreaPanelKind.OUTLINER);
    expect(replaceAreaPaneKind).toHaveBeenCalledWith(DEFAULT_AREA_IDS.top, AreaPanelKind.OUTLINER);
    expect(replaceKind).not.toHaveBeenCalled();
    layer.remove();
  });

  it('rebuilds a panel as a 3D view', () => {
    const { host, replaceAreaPaneKind, layer } = createHost();
    onViewportKindChange(host, DEFAULT_AREA_IDS.inspector, ViewportKind.PERSPECTIVE);
    expect(replaceAreaPaneKind).toHaveBeenCalledWith(DEFAULT_AREA_IDS.inspector, ViewportKind.PERSPECTIVE);
    layer.remove();
  });

  it('switches an Outliner to an Inspector', () => {
    const { host, replaceAreaPaneKind, layer } = createHost();
    onViewportKindChange(host, DEFAULT_AREA_IDS.outliner, AreaPanelKind.INSPECTOR);
    expect(replaceAreaPaneKind).toHaveBeenCalledWith(DEFAULT_AREA_IDS.outliner, AreaPanelKind.INSPECTOR);
    layer.remove();
  });

  it('swaps only the viewport between two 3D kinds', () => {
    const { host, registry, replaceAreaPaneKind, layer } = createHost();
    const replaceKind = vi.spyOn(registry, 'replaceKind').mockReturnValue(null);
    onViewportKindChange(host, DEFAULT_AREA_IDS.top, ViewportKind.SIDE);
    expect(replaceKind).toHaveBeenCalledWith(DEFAULT_AREA_IDS.top, ViewportKind.SIDE);
    expect(replaceAreaPaneKind).not.toHaveBeenCalled();
    layer.remove();
  });

  it('ignores picking the kind a pane already shows, and unknown panes', () => {
    const { host, registry, replaceAreaPaneKind, layer } = createHost();
    const replaceKind = vi.spyOn(registry, 'replaceKind');
    onViewportKindChange(host, DEFAULT_AREA_IDS.outliner, AreaPanelKind.OUTLINER);
    onViewportKindChange(host, DEFAULT_AREA_IDS.top, ViewportKind.TOP);
    onViewportKindChange(host, 'missing', AreaPanelKind.INSPECTOR);
    onViewportKindChange(host, 'missing', ViewportKind.TOP);
    expect(replaceAreaPaneKind).not.toHaveBeenCalled();
    expect(replaceKind).not.toHaveBeenCalled();
    layer.remove();
  });

  it('reports panel picks from the panel title bar menu', () => {
    const { host, panels, replaceAreaPaneKind, layer } = createHost();
    const outliner = panels.getPaneById(DEFAULT_AREA_IDS.outliner)!;
    wirePanelPaneToolbar(host, outliner);
    outliner.getToolbar().getTitleElement().click();
    const buttons = Array.from(outliner.getToolbar().getTypeMenuPanel()!.getElement().querySelectorAll('button'));
    buttons.find((button) => (button.textContent ?? '').includes('Front'))!.click();
    expect(replaceAreaPaneKind).toHaveBeenCalledWith(DEFAULT_AREA_IDS.outliner, ViewportKind.FRONT);
    layer.remove();
  });
});
