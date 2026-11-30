/** A panel a group can create and dispose. */
export interface PanelGroupMember {
  /** Disposes the panel and removes it from the DOM. */
  dispose(): void;
}

/**
 * Owns every open copy of one kind of panel (such as every Outliner pane). The
 * editor talks to the group as if it were one panel: settings such as callbacks
 * are remembered and handed to copies opened later, and refresh calls reach
 * every open copy.
 */
export abstract class PanelGroupBase<TPanel extends PanelGroupMember> {
  private readonly panels: TPanel[] = [];
  private readonly settings = new Map<string, (panel: TPanel) => void>();

  /**
   * Opens a new copy of the panel in a host element, with every remembered
   * setting applied.
   *
   * @param host Element that receives the panel.
   * @returns The new panel.
   */
  panelCreate(host: HTMLElement): TPanel {
    const panel = this.panelConstruct(host);
    this.settings.forEach((apply) => apply(panel));
    this.panels.push(panel);
    this.panelOpened(panel);
    return panel;
  }

  /**
   * Opens a new copy in a host element and returns the function that closes it
   * again, the shape layout panes use to mount content.
   *
   * @param host Element that receives the panel.
   * @returns Closes this copy.
   */
  panelMount(host: HTMLElement): () => void {
    const panel = this.panelCreate(host);
    return () => this.panelRelease(panel);
  }

  /**
   * Disposes one open copy of the panel.
   *
   * @param panel Panel created by this group.
   */
  panelRelease(panel: TPanel): void {
    const index = this.panels.indexOf(panel);
    if (index < 0) return;
    this.panels.splice(index, 1);
    panel.dispose();
  }

  /**
   * Returns every open copy, oldest first.
   *
   * @returns Open panels.
   */
  getPanels(): readonly TPanel[] {
    return this.panels;
  }

  /** Disposes every open copy. Remembered settings stay. */
  dispose(): void {
    [...this.panels].forEach((panel) => this.panelRelease(panel));
  }

  /**
   * Constructs one panel in a host element.
   *
   * @param host Element that receives the panel.
   * @returns New panel.
   */
  protected abstract panelConstruct(host: HTMLElement): TPanel;

  /**
   * Called after a new copy is open and configured, so it can show the current
   * state.
   *
   * @param panel New panel.
   */
  protected abstract panelOpened(panel: TPanel): void;

  /**
   * Remembers a setting under a name, replacing an earlier value with the same
   * name, and applies it to every open copy.
   *
   * @param name Setting name.
   * @param apply Applies the setting to one panel.
   */
  protected settingApply(name: string, apply: (panel: TPanel) => void): void {
    this.settings.set(name, apply);
    this.panels.forEach(apply);
  }

  /**
   * Runs an action on every open copy.
   *
   * @param action Action for one panel.
   */
  protected panelsEach(action: (panel: TPanel) => void): void {
    this.panels.forEach(action);
  }

  /**
   * Returns the oldest open copy.
   *
   * @returns Panel, or null when none is open.
   */
  protected panelFirst(): TPanel | null {
    return this.panels[0] ?? null;
  }
}
