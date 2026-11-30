import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildViewportTypeMenuEntries } from '@/ui/viewport_chrome/viewport_type_menu.js';
import { ViewportToolbar } from '@/ui/viewport_chrome/viewport_toolbar.js';
import { AREA_PANE_KIND_MENU_ORDER, AreaPanelKind } from '@/layout/area/area_pane_kind.js';
import { ShadingMode } from '@/types/shading_mode.js';
import { VIEWPORT_KIND_MENU_ORDER, ViewportKind } from '@/viewports/core/viewport_kind.js';

/**
 * Reads menu entries as labels, with separators as '---'.
 *
 * @param entries Menu entries.
 * @returns Labels.
 */
function labels(entries: ReturnType<typeof buildViewportTypeMenuEntries>): string[] {
  return entries.map((entry) => ('label' in entry && entry.label ? entry.label : '---'));
}

describe('type menu with panel kinds', () => {
  it('keeps the 3D-only menu unchanged by default', () => {
    const entries = buildViewportTypeMenuEntries(ViewportKind.TOP, () => undefined);
    expect(entries).toHaveLength(VIEWPORT_KIND_MENU_ORDER.length);
    expect(labels(entries)).not.toContain('---');
  });

  it('lists the panels after one separator below the 3D views', () => {
    const entries = buildViewportTypeMenuEntries(ViewportKind.TOP, () => undefined, AREA_PANE_KIND_MENU_ORDER);
    const rows = labels(entries);
    expect(rows).toHaveLength(AREA_PANE_KIND_MENU_ORDER.length + 1);
    expect(rows.filter((row) => row === '---')).toHaveLength(1);
    expect(rows.indexOf('---')).toBe(VIEWPORT_KIND_MENU_ORDER.length);
    expect(rows.slice(-2).map((row) => row.replace(/[^A-Za-z]/g, ''))).toEqual(['Outliner', 'Inspector']);
  });

  it('adds no separator for a menu of panels only', () => {
    const entries = buildViewportTypeMenuEntries(AreaPanelKind.OUTLINER, () => undefined, [
      AreaPanelKind.OUTLINER,
      AreaPanelKind.INSPECTOR,
    ]);
    expect(labels(entries)).not.toContain('---');
  });

  it('marks the current panel kind and reports picks', () => {
    const onSelect = vi.fn();
    const entries = buildViewportTypeMenuEntries(AreaPanelKind.INSPECTOR, onSelect, AREA_PANE_KIND_MENU_ORDER);
    const rows = labels(entries);
    const current = buildViewportTypeMenuEntries(AreaPanelKind.OUTLINER, onSelect, AREA_PANE_KIND_MENU_ORDER);
    expect(rows.at(-1)).not.toBe(labels(current).at(-1));
    const outliner = entries.at(-2)!;
    if ('onClick' in outliner) outliner.onClick?.();
    expect(onSelect).toHaveBeenCalledWith(AreaPanelKind.OUTLINER);
  });
});

describe('ViewportToolbar as a panel title bar', () => {
  let parent: HTMLElement;
  let toolbar: ViewportToolbar;

  beforeEach(() => {
    parent = document.body.appendChild(document.createElement('div'));
    toolbar = new ViewportToolbar(parent, 'Outliner', ShadingMode.SOLID);
  });

  afterEach(() => {
    toolbar.dispose();
    parent.remove();
  });

  it('hides the 3D buttons but keeps the title and maximize button', () => {
    toolbar.layoutControlsOnlyApply();
    const maximize = toolbar.getMaximizeButton();
    expect(maximize.parentElement).toBe(toolbar.getElement());
    expect(maximize.style.marginLeft).toBe('auto');
    expect(toolbar.getFitButton().parentElement!.style.display).toBe('none');
    expect(toolbar.getTitleElement().isConnected).toBe(true);
  });

  it('switches its title to the panel name and offers every kind', () => {
    const onKind = vi.fn();
    toolbar.setTypeMenuKinds(AREA_PANE_KIND_MENU_ORDER);
    toolbar.setViewportKind(AreaPanelKind.INSPECTOR);
    toolbar.setOnViewportKindChange(onKind);
    expect(toolbar.getTitleElement().textContent).toContain('Inspector');
    toolbar.getTitleElement().click();
    const buttons = Array.from(toolbar.getTypeMenuPanel()!.getElement().querySelectorAll('button'));
    expect(buttons.some((button) => (button.textContent ?? '').includes('Perspective'))).toBe(true);
    buttons.find((button) => (button.textContent ?? '').includes('Outliner'))!.click();
    expect(onKind).toHaveBeenCalledWith(AreaPanelKind.OUTLINER);
  });

  it('offers only 3D views unless panel kinds are enabled', () => {
    toolbar.setViewportKind(ViewportKind.TOP);
    toolbar.getTitleElement().click();
    const text = toolbar.getTypeMenuPanel()!.getElement().textContent ?? '';
    expect(text).not.toContain('Outliner');
    expect(text).not.toContain('Inspector');
  });
});
