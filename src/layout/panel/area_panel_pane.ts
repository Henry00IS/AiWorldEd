import { Theme } from '@/theme.js';
import { ShadingMode } from '@/types/shading_mode.js';
import { ViewportToolbar } from '@/ui/viewport_chrome/viewport_toolbar.js';
import { ThemeCss } from '@/ui/theme/theme_ui_css_variables.js';
import { applyViewportContainerChromeStyles } from '@/viewports/core/viewport_base.js';
import {
  AREA_PANE_KIND_MENU_ORDER,
  getAreaPaneKindDisplayLabel,
  type AreaPanelKind,
} from '@/layout/area/area_pane_kind.js';

/**
 * Mounts a panel's content into a pane body.
 *
 * @param body Element that receives the content.
 * @returns Releases the content again.
 */
export type AreaPanelContentMount = (body: HTMLElement) => () => void;

/**
 * Layout area that shows a panel (Outliner or Inspector) instead of a 3D view.
 * It carries the same title bar as 3D panes, with the type menu and the
 * maximize button, and never renders 3D.
 */
export class AreaPanelPane {
  private readonly id: string;
  private readonly container: HTMLElement;
  private readonly kind: AreaPanelKind;
  private readonly toolbar: ViewportToolbar;
  private readonly body: HTMLElement;
  private readonly contentRelease: () => void;

  /**
   * Builds the pane chrome and mounts the panel content.
   *
   * @param id Stable area id.
   * @param container Area container element.
   * @param kind Panel kind shown in the pane.
   * @param contentMount Mounts the panel content, or null for an empty pane.
   */
  constructor(id: string, container: HTMLElement, kind: AreaPanelKind, contentMount: AreaPanelContentMount | null) {
    this.id = id;
    this.container = container;
    this.kind = kind;
    applyViewportContainerChromeStyles(container);
    this.toolbar = this.toolbarCreate();
    this.body = this.bodyCreate();
    this.contentRelease = contentMount ? contentMount(this.body) : () => undefined;
  }

  /**
   * Returns the stable area id.
   *
   * @returns Area id.
   */
  getId(): string {
    return this.id;
  }

  /**
   * Returns the panel kind.
   *
   * @returns Panel kind.
   */
  getKind(): AreaPanelKind {
    return this.kind;
  }

  /**
   * Returns the area container.
   *
   * @returns Container element.
   */
  getContainer(): HTMLElement {
    return this.container;
  }

  /**
   * Returns the element below the title bar that holds the panel content.
   *
   * @returns Body element.
   */
  getBody(): HTMLElement {
    return this.body;
  }

  /**
   * Returns the title bar with the type menu and maximize button.
   *
   * @returns Pane toolbar.
   */
  getToolbar(): ViewportToolbar {
    return this.toolbar;
  }

  /** Releases the panel content and removes the pane chrome. */
  dispose(): void {
    this.contentRelease();
    this.toolbar.dispose();
    this.body.remove();
  }

  /**
   * Creates the title bar with only the type menu and maximize button.
   *
   * @returns Pane toolbar.
   */
  private toolbarCreate(): ViewportToolbar {
    const toolbar = new ViewportToolbar(this.container, getAreaPaneKindDisplayLabel(this.kind), ShadingMode.SOLID);
    toolbar.layoutControlsOnlyApply();
    toolbar.setTypeMenuKinds(AREA_PANE_KIND_MENU_ORDER);
    toolbar.setViewportKind(this.kind);
    return toolbar;
  }

  /**
   * Creates the content element that fills the pane below the title bar.
   *
   * @returns Body element.
   */
  private bodyCreate(): HTMLElement {
    const body = this.container.ownerDocument.createElement('div');
    body.classList.add('editor-area-panel-body');
    Object.assign(body.style, { position: 'absolute', left: '0', right: '0', bottom: '0', top: '0' });
    Object.assign(body.style, { display: 'flex', flexDirection: 'column', overflow: 'hidden' });
    body.style.paddingTop = `${Theme.viewportToolbarHeightPx}px`;
    body.style.boxSizing = 'border-box';
    body.style.background = ThemeCss.panelBackground;
    this.container.insertBefore(body, this.toolbar.getElement());
    return body;
  }
}
