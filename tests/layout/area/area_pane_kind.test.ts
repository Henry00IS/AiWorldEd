import { describe, expect, it } from 'vitest';
import {
  AREA_PANE_KIND_MENU_ORDER,
  AREA_PANEL_KIND_MENU_ORDER,
  AreaPanelKind,
  getAreaPaneKindDisplayLabel,
  isAreaPanelKind,
  parseAreaPanelKind,
} from '@/layout/area/area_pane_kind.js';
import {
  areaLeafPayloadKind,
  areaLeafPayloadKindSet,
  createAreaLeafPayload,
  createViewportLeafPayload,
} from '@/layout/area/area_editor_type.js';
import { VIEWPORT_KIND_MENU_ORDER, ViewportKind } from '@/viewports/core/viewport_kind.js';

describe('area pane kinds', () => {
  it('lists every 3D view first and then the Outliner and Inspector', () => {
    expect(AREA_PANE_KIND_MENU_ORDER).toEqual([...VIEWPORT_KIND_MENU_ORDER, ...AREA_PANEL_KIND_MENU_ORDER]);
    expect(AREA_PANEL_KIND_MENU_ORDER).toEqual([AreaPanelKind.OUTLINER, AreaPanelKind.INSPECTOR]);
  });

  it('tells panel kinds from 3D view kinds', () => {
    expect(isAreaPanelKind(AreaPanelKind.OUTLINER)).toBe(true);
    expect(isAreaPanelKind(AreaPanelKind.INSPECTOR)).toBe(true);
    VIEWPORT_KIND_MENU_ORDER.forEach((kind) => expect(isAreaPanelKind(kind)).toBe(false));
  });

  it('parses only known panel kinds', () => {
    expect(parseAreaPanelKind('outliner')).toBe(AreaPanelKind.OUTLINER);
    expect(parseAreaPanelKind('inspector')).toBe(AreaPanelKind.INSPECTOR);
    expect(parseAreaPanelKind('viewport')).toBeNull();
    expect(parseAreaPanelKind('Outliner')).toBeNull();
    expect(parseAreaPanelKind('')).toBeNull();
    expect(parseAreaPanelKind(undefined)).toBeNull();
    expect(parseAreaPanelKind(3)).toBeNull();
    expect(parseAreaPanelKind({})).toBeNull();
  });

  it('labels panels and 3D views', () => {
    expect(getAreaPaneKindDisplayLabel(AreaPanelKind.OUTLINER)).toBe('Outliner');
    expect(getAreaPaneKindDisplayLabel(AreaPanelKind.INSPECTOR)).toBe('Inspector');
    expect(getAreaPaneKindDisplayLabel(ViewportKind.TOP)).toBe('Top');
  });
});

describe('area leaf payloads', () => {
  it('stores a panel kind as the editor type with no viewport kind', () => {
    const payload = createAreaLeafPayload('a', AreaPanelKind.OUTLINER);
    expect(payload).toEqual({ areaId: 'a', editorType: 'outliner' });
    expect('viewportKind' in payload).toBe(false);
    expect(areaLeafPayloadKind(payload)).toBe(AreaPanelKind.OUTLINER);
  });

  it('stores a 3D view kind as a viewport leaf', () => {
    const payload = createAreaLeafPayload('b', ViewportKind.SIDE);
    expect(payload).toEqual(createViewportLeafPayload('b', ViewportKind.SIDE));
    expect(areaLeafPayloadKind(payload)).toBe(ViewportKind.SIDE);
  });

  it('reports no kind for a viewport leaf without a viewport kind', () => {
    expect(areaLeafPayloadKind({ areaId: 'c', editorType: 'viewport' })).toBeNull();
  });

  it('switches a leaf from a 3D view to a panel and back in place', () => {
    const payload = createViewportLeafPayload('d', ViewportKind.FRONT);
    areaLeafPayloadKindSet(payload, AreaPanelKind.INSPECTOR);
    expect(payload).toEqual({ areaId: 'd', editorType: 'inspector' });
    areaLeafPayloadKindSet(payload, ViewportKind.PERSPECTIVE);
    expect(payload).toEqual({ areaId: 'd', editorType: 'viewport', viewportKind: ViewportKind.PERSPECTIVE });
  });

  it('switches between the two panels and keeps the area id', () => {
    const payload = createAreaLeafPayload('e', AreaPanelKind.OUTLINER);
    areaLeafPayloadKindSet(payload, AreaPanelKind.INSPECTOR);
    expect(payload).toEqual({ areaId: 'e', editorType: 'inspector' });
  });
});
