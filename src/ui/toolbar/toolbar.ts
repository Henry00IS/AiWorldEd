import { Theme } from '@/theme.js';
import { PanelMenu } from '@/ui/menu/panel_menu.js';
import { appendMenuDropdownCaret } from '@/ui/menu/menu_dropdown_caret.js';
import { menuRegistry } from '@/ui/menu/menu_registry.js';
import type { ToolbarMenuEntry } from '@/ui/menu/menu_types.js';
import { UiStackLayers } from '@/ui/stack/ui_stack_layers.js';
import { getActiveUiThemePalette, type UiThemePalette } from '@/ui/theme/theme_ui_palette.js';

export type {
  ToolbarDropdownItem,
  ToolbarMenuAction,
  ToolbarMenuEntry,
  ToolbarMenuSeparator,
  ToolbarMenuSubmenu,
} from '@/ui/menu/menu_types.js';

/** Three toolbar presentations available through bottom-edge dragging. */
export type ToolbarSize = 'small' | 'medium' | 'large';

const TOOLBAR_SIZES: readonly ToolbarSize[] = ['small', 'medium', 'large'];
const TOOLBAR_MIN_HEIGHTS: Readonly<Record<ToolbarSize, number>> = {
  small: 36,
  medium: Theme.toolbarHeightPx,
  large: Theme.toolbarHeightPx,
};

/**
 * Horizontal application toolbar with a compact, modern dark chrome. Supports
 * text buttons, icon buttons, dropdown menus, and active states.
 */
export class Toolbar {
  private container: HTMLElement;
  private buttons: HTMLButtonElement[];
  private openMenuPanel: PanelMenu | null;
  private openMenuButton: HTMLButtonElement | null;
  private dropdownPanels: Map<HTMLButtonElement, PanelMenu>;
  private iconButtons: HTMLButtonElement[];
  private buttonLabelsEnabled: boolean;
  private size: ToolbarSize;
  private resizeStartY: number | null;
  private resizeStartIndex: number;
  private resizeHandle: HTMLElement;
  private windowMoveListener: (event: PointerEvent) => void;
  private windowUpListener: () => void;

  /**
   * Creates a new toolbar and appends it to the given container.
   *
   * @param container The parent DOM element to append the toolbar into.
   */
  constructor(container: HTMLElement) {
    this.container = document.createElement('div');
    this.container.classList.add('editor-toolbar');
    this.buttons = [];
    this.openMenuPanel = null;
    this.openMenuButton = null;
    this.dropdownPanels = new Map();
    this.iconButtons = [];
    this.buttonLabelsEnabled = true;
    this.size = 'medium';
    this.resizeStartY = null;
    this.resizeStartIndex = 1;
    this.windowMoveListener = (event) => this.onResizeMove(event);
    this.windowUpListener = () => this.endResize();
    this.applyStyles();
    this.resizeHandle = this.createResizeHandle();
    this.container.appendChild(this.resizeHandle);
    this.applyToolbarSize();
    container.appendChild(this.container);
    document.addEventListener('pointerdown', (event) => {
      this.handleDocumentPointerDown(event);
    });
  }

  /**
   * Adds a text button to the toolbar with a label and click handler.
   *
   * @param label The text displayed on the button.
   * @param onClick The callback invoked when the button is clicked.
   * @returns The created button element.
   */
  addButton(label: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.title = label;
    button.addEventListener('click', onClick);
    this.applyButtonStyles(button, false);
    this.container.appendChild(button);
    this.buttons.push(button);
    return button;
  }

  /**
   * Adds a compact icon-only button with a tooltip label.
   *
   * @param label Accessible name and tooltip text.
   * @param iconSvg Inline SVG markup for the icon.
   * @param onClick Click handler.
   * @returns The created button element.
   */
  addIconButton(label: string, iconSvg: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = iconSvg;
    const visibleLabel = document.createElement('span');
    visibleLabel.textContent = label;
    visibleLabel.dataset['toolbarButtonLabel'] = 'true';
    visibleLabel.style.display = 'none';
    button.appendChild(visibleLabel);
    const icon = button.querySelector('svg');
    icon?.setAttribute('width', '25');
    icon?.setAttribute('height', '25');
    button.addEventListener('click', onClick);
    this.applyButtonStyles(button, true);
    this.container.appendChild(button);
    this.buttons.push(button);
    this.iconButtons.push(button);
    this.applyIconButtonStyle(button, this.size === 'large' && this.buttonLabelsEnabled);
    return button;
  }

  /**
   * Controls whether expanded icon buttons may show their text labels.
   *
   * @param enabled Whether labels are enabled in expanded mode.
   */
  setButtonLabelsEnabled(enabled: boolean): void {
    this.buttonLabelsEnabled = enabled;
    this.refreshIconButtonAppearance();
  }

  /**
   * Applies one of the three supported toolbar sizes.
   *
   * @param size Small, medium, or large.
   */
  setSize(size: ToolbarSize): void {
    this.size = size;
    this.applyToolbarSize();
  }

  /** @returns Current snapped toolbar size. */
  getSize(): ToolbarSize {
    return this.size;
  }

  /**
   * Adds a dropdown menu with actions, separators, and nested submenus under a
   * single header button. Hovering another open top-level menu switches panels
   * like a Windows application menu bar.
   *
   * @param label The dropdown header label.
   * @param items The menu entries (actions, separators, submenus).
   * @param agentRunnable False for menus AI tools may list but never run.
   * @returns The header button element.
   */
  addDropdown(label: string, items: ToolbarMenuEntry[], agentRunnable = true): HTMLButtonElement {
    menuRegistry.add(label, () => items, agentRunnable);
    const wrapper = document.createElement('div');
    wrapper.classList.add('editor-toolbar-dropdown');
    wrapper.style.position = 'relative';
    wrapper.style.display = 'inline-flex';
    wrapper.style.alignItems = 'center';
    const button = document.createElement('button');
    button.classList.add('editor-toolbar-menu-button');
    button.type = 'button';
    button.textContent = label;
    button.title = label;
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    this.applyButtonStyles(button, false);
    this.appendDropdownCaret(button);
    const panel = new PanelMenu(items, () => this.closeOpenMenu());
    this.dropdownPanels.set(button, panel);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      this.toggleDropdownMenu(panel, button);
    });
    button.addEventListener('mouseenter', () => {
      this.openDropdownOnHover(panel, button);
    });
    wrapper.appendChild(button);
    wrapper.appendChild(panel.getElement());
    this.container.appendChild(wrapper);
    this.buttons.push(button);
    return button;
  }

  /** Adds a visual separator between toolbar groups. */
  addSeparator(): void {
    const separator = document.createElement('div');
    separator.classList.add('editor-toolbar-separator');
    this.applySeparatorStyles(separator);
    this.container.appendChild(separator);
  }

  /**
   * Adds a flexible spacer that pushes following controls to the trailing edge
   * of the toolbar row.
   */
  addTrailingSpacer(): void {
    const spacer = document.createElement('div');
    spacer.dataset['toolbarTrailingSpacer'] = 'true';
    spacer.style.flex = '1 1 auto';
    spacer.style.minWidth = '12px';
    spacer.style.height = '1px';
    this.container.appendChild(spacer);
  }

  /**
   * Sets whether a specific button should appear active (selected).
   *
   * @param index The button index in the toolbar.
   * @param active Whether the button should be highlighted as active.
   */
  setButtonActive(index: number, active: boolean): void {
    if (index < 0 || index >= this.buttons.length) return;
    this.applyActiveVisual(this.buttons[index]!, active);
  }

  /**
   * Finds the first button whose label or aria-label starts with the given
   * text.
   *
   * @param labelPrefix The button label prefix to match.
   * @param active Whether the button should appear active.
   */
  setButtonActiveByLabel(labelPrefix: string, active: boolean): void {
    const button = this.findButtonByLabelPrefix(labelPrefix);
    if (!button) return;
    this.applyActiveVisual(button, active);
  }

  /**
   * Tells whether a button shows as active (a lit toggle such as Pos Lock).
   *
   * @param title Button label or title.
   * @returns True when active.
   */
  isButtonActiveByTitle(title: string): boolean {
    return this.buttons.some((entry) => this.buttonIsNamed(entry, title) && entry.dataset['active'] === 'true');
  }

  /**
   * Returns the total number of buttons in the toolbar.
   *
   * @returns The button count.
   */
  getButtonCount(): number {
    return this.buttons.length;
  }

  /**
   * Returns the index of the first button whose label starts with the prefix.
   *
   * @param labelPrefix The label prefix to search for.
   * @returns The button index, or -1 if not found.
   */
  getButtonIndexByLabel(labelPrefix: string): number {
    return this.buttons.findIndex((entry) => this.buttonMatchesPrefix(entry, labelPrefix));
  }

  /**
   * Clicks the button with a name, as the user would (VR workbench). The name
   * is its exact label, or its title when it has no tooltip of its own (text
   * buttons such as Pos Lock carry a longer tooltip as their title).
   *
   * @param title Button label or title.
   * @returns True when an enabled button was clicked.
   */
  clickButtonByTitle(title: string): boolean {
    const button = this.buttons.find((entry) => this.buttonIsNamed(entry, title) && !entry.disabled);
    button?.click();
    return button !== undefined;
  }

  /** Disposes the toolbar by removing it from the DOM. */
  dispose(): void {
    if (this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.buttons = [];
    this.openMenuPanel = null;
    this.openMenuButton = null;
    this.dropdownPanels.clear();
    this.iconButtons = [];
    window.removeEventListener('pointermove', this.windowMoveListener);
    window.removeEventListener('pointerup', this.windowUpListener);
  }

  /** Repaints the toolbar strip and every button for the active UI theme. */
  refreshThemeChrome(): void {
    this.applyStyles();
    this.buttons.forEach((button) => this.applyButtonStyles(button, this.iconButtons.includes(button)));
    this.container.querySelectorAll<HTMLElement>('.editor-toolbar-separator').forEach((separator) => {
      this.applySeparatorStyles(separator);
    });
  }

  /**
   * Creates the draggable strip along the toolbar's bottom edge.
   *
   * @returns Resize handle element.
   */
  private createResizeHandle(): HTMLElement {
    const handle = document.createElement('span');
    handle.classList.add('editor-toolbar-resize-handle');
    handle.title = 'Drag to resize toolbar';
    handle.style.position = 'absolute';
    handle.style.left = '0';
    handle.style.right = '0';
    handle.style.bottom = '0';
    handle.style.height = '6px';
    handle.style.cursor = 'ns-resize';
    handle.style.zIndex = '2';
    handle.style.borderTop = '1px solid rgba(var(--aiworlded-ink-rgb, 255, 255, 255), 0.06)';
    handle.addEventListener('pointerdown', (event) => this.beginResize(event));
    return handle;
  }

  /**
   * Begins a window-captured toolbar resize gesture.
   *
   * @param event Pointer press on the bottom resize edge.
   */
  private beginResize(event: PointerEvent): void {
    event.preventDefault();
    this.resizeStartY = event.clientY;
    this.resizeStartIndex = TOOLBAR_SIZES.indexOf(this.size);
    window.addEventListener('pointermove', this.windowMoveListener);
    window.addEventListener('pointerup', this.windowUpListener);
  }

  /**
   * Snaps live resize movement to one of the three toolbar sizes.
   *
   * @param event Window pointer movement during resizing.
   */
  private onResizeMove(event: PointerEvent): void {
    if (this.resizeStartY === null) return;
    const rowDelta = Math.round((event.clientY - this.resizeStartY) / 36);
    const nextIndex = Math.max(0, Math.min(2, this.resizeStartIndex + rowDelta));
    this.setSize(TOOLBAR_SIZES[nextIndex]!);
  }

  /** Ends the active toolbar resize gesture. */
  private endResize(): void {
    this.resizeStartY = null;
    window.removeEventListener('pointermove', this.windowMoveListener);
    window.removeEventListener('pointerup', this.windowUpListener);
  }

  /** Applies the snapped presentation without reserving unused toolbar rows. */
  private applyToolbarSize(): void {
    this.container.style.height = 'auto';
    this.container.style.minHeight = `${TOOLBAR_MIN_HEIGHTS[this.size]}px`;
    // Equal vertical padding keeps menu and icon buttons centered; the bottom
    // resize handle overlays the edge and does not need extra padding.
    this.container.style.padding = '6px 8px';
    this.refreshIconButtonAppearance();
  }

  /** Applies icon and text visibility for the current toolbar state. */
  private refreshIconButtonAppearance(): void {
    const showLabels = this.size === 'large' && this.buttonLabelsEnabled;
    this.iconButtons.forEach((button) => this.applyIconButtonStyle(button, showLabels));
  }

  /**
   * Applies the current state presentation to one icon button.
   *
   * @param button Icon button to update.
   * @param showLabel Whether its text label should be visible.
   */
  private applyIconButtonStyle(button: HTMLButtonElement, showLabel: boolean): void {
    const label = button.querySelector('[data-toolbar-button-label]') as HTMLElement | null;
    const icon = button.querySelector('svg');
    const iconSize = this.size === 'small' ? '16' : '25';
    if (label) label.style.display = showLabel ? '' : 'none';
    if (icon) icon.style.display = showLabel ? 'none' : '';
    icon?.setAttribute('width', iconSize);
    icon?.setAttribute('height', iconSize);
    button.style.width = showLabel ? 'auto' : '';
    button.style.padding = showLabel ? '0 8px' : '0';
    button.style.minWidth = this.size === 'small' ? '24px' : showLabel ? '0' : '30px';
    button.style.height = this.size === 'small' ? '24px' : '28px';
  }

  /** Applies the toolbar container styles as a single compact strip. */
  private applyStyles(): void {
    const palette = getActiveUiThemePalette();
    this.container.style.display = 'flex';
    this.container.style.position = 'relative';
    this.container.style.flexWrap = 'wrap';
    this.container.style.alignItems = 'center';
    this.container.style.alignContent = 'center';
    this.container.style.justifyContent = 'flex-start';
    this.container.style.minHeight = `${Theme.toolbarHeightPx}px`;
    this.container.style.padding = '6px 8px';
    this.container.style.gap = '4px';
    this.container.style.rowGap = '4px';
    this.container.style.background = palette.toolbarGradient;
    this.container.style.borderBottom = `1px solid ${palette.chromeBorderColor}`;
    this.container.style.boxShadow = 'inset 0 -1px 0 rgba(var(--aiworlded-ink-rgb, 255, 255, 255), 0.03)';
    this.container.style.userSelect = 'none';
    this.container.style.maxWidth = '100%';
    this.container.style.overflow = 'visible';
    this.container.style.boxSizing = 'border-box';
    this.container.style.flexShrink = '0';
    this.container.style.zIndex = String(UiStackLayers.mainToolbar);
    this.container.style.fontFamily = Theme.uiFontFamily;
  }

  /**
   * Applies styles to individual toolbar buttons.
   *
   * @param button The button element to style.
   * @param iconOnly Whether the button is an icon-only control.
   */
  private applyButtonStyles(button: HTMLButtonElement, iconOnly: boolean): void {
    const palette = getActiveUiThemePalette();
    this.applyButtonLayoutStyles(button, iconOnly);
    this.applyButtonTypeStyles(button);
    if (button.dataset['active'] !== 'true') {
      this.applyButtonRestingChrome(button, palette);
    }
    this.bindToolbarButtonHover(button);
  }

  /**
   * Applies layout metrics for a toolbar button.
   *
   * @param button The button element to style.
   * @param iconOnly Whether the button is an icon-only control.
   */
  private applyButtonLayoutStyles(button: HTMLButtonElement, iconOnly: boolean): void {
    button.style.display = 'inline-flex';
    button.style.alignItems = 'center';
    button.style.justifyContent = 'center';
    button.style.gap = '4px';
    button.style.padding = iconOnly ? '0' : '5px 10px';
    button.style.minWidth = iconOnly ? '30px' : '0';
    button.style.height = '28px';
    button.style.borderRadius = '5px';
  }

  /**
   * Applies typography and transition chrome for a toolbar button.
   *
   * @param button The button element to style.
   */
  private applyButtonTypeStyles(button: HTMLButtonElement): void {
    button.style.cursor = 'pointer';
    button.style.fontFamily = Theme.uiFontFamily;
    button.style.fontSize = '12px';
    button.style.fontWeight = '500';
    button.style.letterSpacing = '0.01em';
    button.style.whiteSpace = 'nowrap';
    button.style.boxShadow = 'none';
    button.style.transition = 'background 80ms ease, border-color 80ms ease, color 80ms ease';
  }

  /**
   * Binds toolbar button hover chrome once so theme refresh does not stack
   * listeners.
   *
   * @param button Toolbar button element.
   */
  private bindToolbarButtonHover(button: HTMLButtonElement): void {
    if (button.dataset['aiworldedToolbarHoverBound'] === '1') {
      return;
    }
    button.dataset['aiworldedToolbarHoverBound'] = '1';
    button.addEventListener('mouseenter', () => {
      if (button.dataset['active'] !== 'true') {
        const hoverPalette = getActiveUiThemePalette();
        button.style.background = hoverPalette.controlHoverBackground;
        button.style.borderColor = hoverPalette.controlHoverBorderColor;
      }
    });
    button.addEventListener('mouseleave', () => {
      if (button.dataset['active'] !== 'true') {
        button.style.background = 'transparent';
        button.style.borderColor = 'transparent';
      }
    });
  }

  /**
   * Appends a subtle dropdown caret to a menu header button.
   *
   * @param button Dropdown header button.
   */
  private appendDropdownCaret(button: HTMLButtonElement): void {
    appendMenuDropdownCaret(button, document, '2px');
  }

  /**
   * Applies the unselected resting chrome to a toolbar button.
   *
   * @param button The button to update.
   * @param palette Palette supplying the resting colors.
   */
  private applyButtonRestingChrome(button: HTMLButtonElement, palette: UiThemePalette): void {
    button.style.border = '1px solid transparent';
    button.style.background = 'transparent';
    button.style.color = palette.controlTextColor;
  }

  /**
   * Applies selected/unselected visuals to a toolbar button.
   *
   * @param button The button to update.
   * @param active Whether the button is selected.
   */
  private applyActiveVisual(button: HTMLButtonElement, active: boolean): void {
    const palette = getActiveUiThemePalette();
    button.dataset['active'] = active ? 'true' : 'false';
    if (active) {
      button.style.background = palette.dialogTabActiveBackground;
      button.style.borderColor = palette.dialogTabActiveBorderColor;
      button.style.color = palette.dialogTabActiveTextColor;
    } else {
      this.applyButtonRestingChrome(button, palette);
    }
  }

  /**
   * Applies styles to separator elements.
   *
   * @param separator The separator element to style.
   */
  private applySeparatorStyles(separator: HTMLElement): void {
    const palette = getActiveUiThemePalette();
    separator.style.width = '1px';
    separator.style.height = '18px';
    separator.style.background = palette.menuSeparatorColor;
    separator.style.margin = '0 4px';
    separator.style.flexShrink = '0';
  }

  /**
   * Toggles a dropdown menu open or closed.
   *
   * @param panel The menu panel to toggle.
   * @param button The header button that owns the menu.
   */
  private toggleDropdownMenu(panel: PanelMenu, button: HTMLButtonElement): void {
    if (this.openMenuPanel === panel) {
      this.closeOpenMenu();
      return;
    }
    this.openDropdownMenu(panel, button);
  }

  /**
   * Opens a different dropdown after the pointer enters its header when a menu
   * bar panel is already open.
   *
   * @param panel The menu panel to open.
   * @param button The header button that owns the menu.
   */
  private openDropdownOnHover(panel: PanelMenu, button: HTMLButtonElement): void {
    if (this.openMenuPanel && this.openMenuPanel !== panel) {
      this.openDropdownMenu(panel, button);
    }
  }

  /**
   * Opens a dropdown after closing whichever menu is currently visible.
   *
   * @param panel The menu panel to open.
   * @param button The header button that owns the menu.
   */
  private openDropdownMenu(panel: PanelMenu, button: HTMLButtonElement): void {
    this.closeOpenMenu();
    panel.open(button);
    this.openMenuPanel = panel;
    this.openMenuButton = button;
    button.setAttribute('aria-expanded', 'true');
  }

  /** Closes the currently open dropdown menu if any. */
  private closeOpenMenu(): void {
    if (!this.openMenuPanel) return;
    this.openMenuPanel.close();
    this.openMenuButton?.setAttribute('aria-expanded', 'false');
    this.openMenuPanel = null;
    this.openMenuButton = null;
  }

  /**
   * Closes dropdowns when the user clicks outside the toolbar and open menu.
   *
   * @param event The document pointer event.
   */
  private handleDocumentPointerDown(event: Event): void {
    if (!this.openMenuPanel) return;
    const target = event.target as Node | null;
    if (!target) return;
    if (this.container.contains(target)) return;
    if (this.openMenuPanel.getElement().contains(target)) return;
    this.closeOpenMenu();
  }

  /**
   * Finds a toolbar button by label or aria-label prefix.
   *
   * @param labelPrefix Prefix to match.
   * @returns Matching button or undefined.
   */
  private findButtonByLabelPrefix(labelPrefix: string): HTMLButtonElement | undefined {
    return this.buttons.find((entry) => this.buttonMatchesPrefix(entry, labelPrefix));
  }

  /**
   * Tells whether a button goes by a name: its title, aria-label or visible
   * label, exactly.
   *
   * @param button Button to inspect.
   * @param name Name to match.
   * @returns True when the button matches.
   */
  private buttonIsNamed(button: HTMLButtonElement, name: string): boolean {
    if (button.title === name || button.getAttribute('aria-label') === name) return true;
    return (button.textContent || '').trim() === name;
  }

  /**
   * Returns whether a button's visible label or aria-label starts with the
   * prefix.
   *
   * @param button Button to inspect.
   * @param labelPrefix Prefix to match.
   * @returns True when the button matches.
   */
  private buttonMatchesPrefix(button: HTMLButtonElement, labelPrefix: string): boolean {
    const text = (button.textContent || '').trim();
    if (text.startsWith(labelPrefix)) return true;
    const aria = button.getAttribute('aria-label') || '';
    return aria.startsWith(labelPrefix);
  }
}
