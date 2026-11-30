import type { ViewportKind } from '@/viewports/core/viewport_kind.js';
import { isAreaPanelKind, type AreaPaneKind, type AreaPanelKind } from '@/layout/area/area_pane_kind.js';

/**
 * Content kind hosted by a layout area: a 3D viewport, or a panel such as the
 * Outliner or the Inspector.
 */
export type AreaEditorType = 'viewport' | AreaPanelKind;

/** Payload stored on each leaf of the area layout tree. */
export interface AreaLeafPayload {
  /** Stable area identity across splits that keep this leaf. */
  areaId: string;
  /** Editor content type for this area. */
  editorType: AreaEditorType;
  /**
   * Viewport projection kind when {@link editorType} is `viewport`. Panel areas
   * omit it.
   */
  viewportKind?: ViewportKind;
}

/**
 * Creates a viewport area payload.
 *
 * @param areaId Stable area id.
 * @param viewportKind Projection kind for the pane.
 * @returns Leaf payload for a viewport area.
 */
export function createViewportLeafPayload(areaId: string, viewportKind: ViewportKind): AreaLeafPayload {
  return {
    areaId,
    editorType: 'viewport',
    viewportKind,
  };
}

/**
 * Creates an area payload for any kind: a viewport payload for 3D kinds, a
 * panel payload without a viewport kind for panel kinds.
 *
 * @param areaId Stable area id.
 * @param kind Area kind.
 * @returns Leaf payload.
 */
export function createAreaLeafPayload(areaId: string, kind: AreaPaneKind): AreaLeafPayload {
  if (isAreaPanelKind(kind)) return { areaId, editorType: kind };
  return createViewportLeafPayload(areaId, kind);
}

/**
 * Returns the kind an area payload hosts.
 *
 * @param payload Leaf payload.
 * @returns Viewport kind, panel kind, or null for a viewport payload missing
 *   its kind.
 */
export function areaLeafPayloadKind(payload: AreaLeafPayload): AreaPaneKind | null {
  if (payload.editorType !== 'viewport') return payload.editorType;
  return payload.viewportKind ?? null;
}

/**
 * Switches an area payload to another kind in place, keeping its area id.
 *
 * @param payload Leaf payload to update.
 * @param kind New area kind.
 */
export function areaLeafPayloadKindSet(payload: AreaLeafPayload, kind: AreaPaneKind): void {
  const next = createAreaLeafPayload(payload.areaId, kind);
  payload.editorType = next.editorType;
  if (next.viewportKind === undefined) {
    delete payload.viewportKind;
    return;
  }
  payload.viewportKind = next.viewportKind;
}
