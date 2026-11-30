import { VIEWPORT_KIND_MENU_ORDER, ViewportKind, getViewportKindDisplayLabel } from '@/viewports/core/viewport_kind.js';

/** Kind of non-3D panel an area can host instead of a 3D view. */
export enum AreaPanelKind {
  OUTLINER = 'outliner',
  INSPECTOR = 'inspector',
}

/** Every kind an area can host: a 3D view kind or a panel kind. */
export type AreaPaneKind = ViewportKind | AreaPanelKind;

/** Display labels for the panel kinds. */
const AREA_PANEL_KIND_LABELS: Readonly<Record<AreaPanelKind, string>> = {
  [AreaPanelKind.OUTLINER]: 'Outliner',
  [AreaPanelKind.INSPECTOR]: 'Inspector',
};

/** Panel kinds in type-menu order. */
export const AREA_PANEL_KIND_MENU_ORDER: readonly AreaPanelKind[] = [AreaPanelKind.OUTLINER, AreaPanelKind.INSPECTOR];

/** Every area kind in type-menu order: the 3D views first, then the panels. */
export const AREA_PANE_KIND_MENU_ORDER: readonly AreaPaneKind[] = [
  ...VIEWPORT_KIND_MENU_ORDER,
  ...AREA_PANEL_KIND_MENU_ORDER,
];

/**
 * Returns whether a kind is a panel kind (no 3D rendering).
 *
 * @param kind Area kind to test.
 * @returns True for Outliner and Inspector.
 */
export function isAreaPanelKind(kind: AreaPaneKind): kind is AreaPanelKind {
  return (AREA_PANEL_KIND_MENU_ORDER as readonly string[]).includes(kind);
}

/**
 * Parses a raw value into a panel kind.
 *
 * @param value Candidate kind value.
 * @returns Matching panel kind or null.
 */
export function parseAreaPanelKind(value: unknown): AreaPanelKind | null {
  if (typeof value !== 'string') return null;
  const match = AREA_PANEL_KIND_MENU_ORDER.find((kind) => kind === value);
  return match ?? null;
}

/**
 * Returns the type-menu and title label for any area kind.
 *
 * @param kind Area kind.
 * @returns Human-readable label (e.g. "Top" or "Outliner").
 */
export function getAreaPaneKindDisplayLabel(kind: AreaPaneKind): string {
  if (isAreaPanelKind(kind)) return AREA_PANEL_KIND_LABELS[kind];
  return getViewportKindDisplayLabel(kind);
}
