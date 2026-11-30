import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AreaPanelRegistry } from '@/layout/panel/area_panel_registry.js';
import { AreaPanelPane } from '@/layout/panel/area_panel_pane.js';
import { AreaPanelKind } from '@/layout/area/area_pane_kind.js';
import { Theme } from '@/theme.js';

describe('AreaPanelPane', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.body.appendChild(document.createElement('div'));
  });

  afterEach(() => container.remove());

  it('builds a title bar and a body below it and mounts the content in the body', () => {
    const mount = vi.fn((body: HTMLElement) => {
      body.appendChild(document.createElement('section'));
      return () => undefined;
    });
    const pane = new AreaPanelPane('o', container, AreaPanelKind.OUTLINER, mount);
    expect(mount).toHaveBeenCalledWith(pane.getBody());
    expect(pane.getBody().parentElement).toBe(container);
    expect(pane.getBody().style.paddingTop).toBe(`${Theme.viewportToolbarHeightPx}px`);
    expect(pane.getBody().querySelector('section')).not.toBeNull();
    expect(pane.getToolbar().getTitleElement().textContent).toContain('Outliner');
    expect(pane.getId()).toBe('o');
    expect(pane.getKind()).toBe(AreaPanelKind.OUTLINER);
    expect(pane.getContainer()).toBe(container);
  });

  it('keeps the title bar above the body in paint order', () => {
    const pane = new AreaPanelPane('i', container, AreaPanelKind.INSPECTOR, null);
    const children = Array.from(container.children);
    expect(children.indexOf(pane.getBody())).toBeLessThan(children.indexOf(pane.getToolbar().getElement()));
  });

  it('works with no content and removes its chrome on dispose', () => {
    const pane = new AreaPanelPane('i', container, AreaPanelKind.INSPECTOR, null);
    pane.dispose();
    expect(container.querySelector('.editor-area-panel-body')).toBeNull();
    expect(pane.getToolbar().getElement().isConnected).toBe(false);
  });

  it('releases its content on dispose', () => {
    const release = vi.fn();
    new AreaPanelPane('o', container, AreaPanelKind.OUTLINER, () => release).dispose();
    expect(release).toHaveBeenCalledOnce();
  });
});

describe('AreaPanelRegistry', () => {
  let containers: HTMLElement[];

  beforeEach(() => {
    containers = [0, 1, 2].map(() => document.body.appendChild(document.createElement('div')));
  });

  afterEach(() => containers.forEach((container) => container.remove()));

  it('mounts the content registered for each kind', () => {
    const registry = new AreaPanelRegistry();
    const outliner = vi.fn(() => () => undefined);
    const inspector = vi.fn(() => () => undefined);
    registry.contentMountSet(AreaPanelKind.OUTLINER, outliner);
    registry.contentMountSet(AreaPanelKind.INSPECTOR, inspector);
    registry.addPane('a', containers[0]!, AreaPanelKind.OUTLINER);
    registry.addPane('b', containers[1]!, AreaPanelKind.OUTLINER);
    registry.addPane('c', containers[2]!, AreaPanelKind.INSPECTOR);
    expect(outliner).toHaveBeenCalledTimes(2);
    expect(inspector).toHaveBeenCalledTimes(1);
    expect(registry.getPanes().map((pane) => pane.getId())).toEqual(['a', 'b', 'c']);
  });

  it('opens an empty pane for a kind with no content', () => {
    const registry = new AreaPanelRegistry();
    expect(registry.addPane('a', containers[0]!, AreaPanelKind.INSPECTOR).getBody().children).toHaveLength(0);
  });

  it('replaces a pane added again under the same id', () => {
    const registry = new AreaPanelRegistry();
    const release = vi.fn();
    registry.contentMountSet(AreaPanelKind.OUTLINER, () => release);
    const first = registry.addPane('a', containers[0]!, AreaPanelKind.OUTLINER);
    const second = registry.addPane('a', containers[0]!, AreaPanelKind.INSPECTOR);
    expect(release).toHaveBeenCalledOnce();
    expect(registry.getPanes()).toEqual([second]);
    expect(registry.getPaneById('a')).not.toBe(first);
    expect(registry.getPaneById('a')?.getKind()).toBe(AreaPanelKind.INSPECTOR);
  });

  it('removes panes by id and reports unknown ids', () => {
    const registry = new AreaPanelRegistry();
    registry.addPane('a', containers[0]!, AreaPanelKind.OUTLINER);
    expect(registry.removePane('missing')).toBe(false);
    expect(registry.removePane('a')).toBe(true);
    expect(registry.removePane('a')).toBe(false);
    expect(registry.getPaneById('a')).toBeNull();
  });

  it('disposes every pane and releases all content', () => {
    const registry = new AreaPanelRegistry();
    const release = vi.fn();
    registry.contentMountSet(AreaPanelKind.OUTLINER, () => release);
    containers.forEach((container, index) => registry.addPane(`p${index}`, container, AreaPanelKind.OUTLINER));
    registry.dispose();
    expect(release).toHaveBeenCalledTimes(3);
    expect(registry.getPanes()).toHaveLength(0);
  });
});
