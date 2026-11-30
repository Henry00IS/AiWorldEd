import type { ToolbarMenuEntry } from '@/ui/menu/menu_types.js';
import { VIEWPORT_KIND_MENU_ORDER } from '@/viewports/core/viewport_kind.js';
import { getAreaPaneKindDisplayLabel, isAreaPanelKind, type AreaPaneKind } from '@/layout/area/area_pane_kind.js';

/**
 * Builds menu entries for switching a pane kind.
 *
 * @param currentKind Currently active kind for the pane.
 * @param onSelect Invoked when the user chooses a kind.
 * @param kinds Kinds the menu offers, in order (3D views only by default).
 * @returns Menu entries for MenuPanel.
 */
export function buildViewportTypeMenuEntries(
  currentKind: AreaPaneKind,
  onSelect: (kind: AreaPaneKind) => void,
  kinds: readonly AreaPaneKind[] = VIEWPORT_KIND_MENU_ORDER,
): ToolbarMenuEntry[] {
  const entries: ToolbarMenuEntry[] = [];
  kinds.forEach((kind, index) => {
    if (startsPanelGroup(kinds, index)) entries.push({ kind: 'separator' });
    entries.push({ label: formatKindMenuLabel(kind, currentKind), onClick: () => onSelect(kind) });
  });
  return entries;
}

/**
 * Returns whether a menu row is the first panel kind after 3D view kinds, where
 * a separator splits the two groups.
 *
 * @param kinds Kinds in menu order.
 * @param index Row index.
 * @returns True when a separator belongs before the row.
 */
function startsPanelGroup(kinds: readonly AreaPaneKind[], index: number): boolean {
  const previous = kinds[index - 1];
  if (previous === undefined) return false;
  return isAreaPanelKind(kinds[index]!) && !isAreaPanelKind(previous);
}

/**
 * Formats a kind label, marking the active selection.
 *
 * @param kind Menu kind.
 * @param currentKind Active pane kind.
 * @returns Display label for the row.
 */
function formatKindMenuLabel(kind: AreaPaneKind, currentKind: AreaPaneKind): string {
  const label = getAreaPaneKindDisplayLabel(kind);
  if (kind === currentKind) return `✓ ${label}`;
  return label;
}
