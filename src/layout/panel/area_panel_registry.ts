import type { AreaPanelKind } from '@/layout/area/area_pane_kind.js';
import { AreaPanelPane, type AreaPanelContentMount } from '@/layout/panel/area_panel_pane.js';

/**
 * Owns the layout areas that show panels (Outliner, Inspector) instead of 3D
 * views. The viewport registry keeps owning the 3D panes, so render and input
 * code never sees panel areas.
 */
export class AreaPanelRegistry {
  private readonly panes: AreaPanelPane[] = [];
  private readonly contentMounts = new Map<AreaPanelKind, AreaPanelContentMount>();

  /**
   * Sets how the content of one panel kind is mounted into new panes.
   *
   * @param kind Panel kind.
   * @param mount Content mount for that kind.
   */
  contentMountSet(kind: AreaPanelKind, mount: AreaPanelContentMount): void {
    this.contentMounts.set(kind, mount);
  }

  /**
   * Opens a panel pane in an area container, replacing an older pane with the
   * same area id.
   *
   * @param id Stable area id.
   * @param container Area container element.
   * @param kind Panel kind to show.
   * @returns The new pane.
   */
  addPane(id: string, container: HTMLElement, kind: AreaPanelKind): AreaPanelPane {
    this.removePane(id);
    const pane = new AreaPanelPane(id, container, kind, this.contentMounts.get(kind) ?? null);
    this.panes.push(pane);
    return pane;
  }

  /**
   * Closes the panel pane of an area.
   *
   * @param id Area id.
   * @returns True when a pane was removed.
   */
  removePane(id: string): boolean {
    const index = this.panes.findIndex((pane) => pane.getId() === id);
    if (index < 0) return false;
    const [pane] = this.panes.splice(index, 1);
    pane!.dispose();
    return true;
  }

  /**
   * Returns the panel pane of an area.
   *
   * @param id Area id.
   * @returns Pane, or null when the area shows no panel.
   */
  getPaneById(id: string): AreaPanelPane | null {
    return this.panes.find((pane) => pane.getId() === id) ?? null;
  }

  /**
   * Returns every panel pane in the order they opened.
   *
   * @returns Panel panes.
   */
  getPanes(): readonly AreaPanelPane[] {
    return this.panes;
  }

  /** Closes every panel pane. */
  dispose(): void {
    [...this.panes].forEach((pane) => this.removePane(pane.getId()));
  }
}
