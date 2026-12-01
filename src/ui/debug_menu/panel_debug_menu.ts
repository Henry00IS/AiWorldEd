import { PanelFloating } from '@/ui/floating_panel/panel_floating.js';
import { applyFloatingPanelToolChrome } from '@/ui/floating_panel/panel_floating_tool_chrome.js';
import { createFloatingPanelResizeGrip } from '@/ui/floating_panel/panel_floating_resize.js';
import { styleFloatingPanelStatusBar } from '@/ui/floating_panel/panel_floating_status_bar.js';
import {
  applySettingsTabSelectedState,
  ensureSettingsDialogStyles,
  styleSettingsTabBar,
  styleSettingsTabButton,
} from '@/ui/settings/dialog_settings_styles.js';
import { sharedAiCaptureDebugStore, type StoreAiCaptureDebug } from '@/ai/client/store_ai_capture_debug.js';
import type { ManagerImage } from '@/texture/image_manager/manager_image.js';
import { getImageManager } from '@/texture/image_manager/image_manager_shared.js';
import { DebugMenuCaptures } from './debug_menu_captures.js';
import { DebugMenuImages } from './debug_menu_images.js';
import { DebugMenuMemory } from './debug_menu_memory.js';
import type { DebugMenuTab } from './debug_menu_tab.js';

/** Smallest size the Debug Menu can be resized to, in CSS pixels. */
const DEBUG_MENU_MIN_WIDTH_PX = 420;
const DEBUG_MENU_MIN_HEIGHT_PX = 260;

/** How often the visible tab refreshes while the menu is open. */
const DEBUG_MENU_REFRESH_MS = 1000;

/**
 * Floating Debug Menu with tabs: AI view_capture images, the image manager's
 * handles and memory figures. Only the selected tab is built, and only while
 * the menu is open.
 */
export class PanelDebugMenu extends PanelFloating {
  private readonly tabs: DebugMenuTab[];
  private readonly tabButtons: HTMLButtonElement[] = [];
  private readonly content = document.createElement('div');
  private readonly tabBar = document.createElement('div');
  private readonly statusBar = document.createElement('div');
  private selected = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  /**
   * Creates the Debug Menu.
   *
   * @param host Parent element (editor root / toolbar container).
   * @param defaultAnchor Element used for default open position.
   * @param store AI capture store (defaults to the shared one).
   * @param manager Image manager (defaults to the shared one).
   */
  constructor(
    host: HTMLElement,
    defaultAnchor: HTMLElement | null = null,
    store: StoreAiCaptureDebug = sharedAiCaptureDebugStore,
    manager: ManagerImage = getImageManager(),
  ) {
    super(host, { corner: 'bottom-right', insetBelowViewportToolbar: false }, defaultAnchor);
    this.tabs = [new DebugMenuCaptures(store), new DebugMenuImages(manager), new DebugMenuMemory(manager, store)];
    this.root.classList.add('editor-debug-menu-panel');
    applyFloatingPanelToolChrome(this.root, {
      width: 'min(780px, calc(100vw - 32px))',
      height: '70vh',
      minWidth: `${DEBUG_MENU_MIN_WIDTH_PX}px`,
      minHeight: `${DEBUG_MENU_MIN_HEIGHT_PX}px`,
      borderBox: true,
      borderRadiusPx: 8,
      boxShadow: '0 10px 28px rgba(0, 0, 0, calc(0.55 * var(--aiworlded-shadow-strength, 1)))',
      overflowHidden: true,
    });
    this.root.style.resize = 'none';
    this.root.style.display = 'flex';
    this.root.style.flexDirection = 'column';
    this.root.appendChild(this.createStandardTitleBar({ titleText: 'Debug Menu' }).bar);
    this.root.appendChild(this.tabBarBuild());
    this.content.style.flex = '1';
    this.content.style.minHeight = '0';
    this.content.style.minWidth = '0';
    this.content.style.display = 'flex';
    this.content.style.flexDirection = 'column';
    this.content.setAttribute('role', 'tabpanel');
    this.root.appendChild(this.content);
    // The texture browser's status line: the selected tab's figures, with the resize grip on it.
    styleFloatingPanelStatusBar(this.statusBar);
    this.statusBar.setAttribute('role', 'status');
    // A button in a tab (Clear cache) shows its result at once.
    this.content.addEventListener('click', () => this.statusSync());
    this.root.appendChild(this.statusBar);
    // The tool windows' orange southeast grip (chat, project browser); tabs fill the new size.
    this.root.appendChild(
      createFloatingPanelResizeGrip(this.root, {
        minWidth: DEBUG_MENU_MIN_WIDTH_PX,
        minHeight: DEBUG_MENU_MIN_HEIGHT_PX,
        place: (left, top) => this.setTopLeftPosition(left, top),
        done: () => this.clampToScreen(),
      }),
    );
  }

  /**
   * Selects a tab.
   *
   * @param index Tab index (0 view capture, 1 image handles, 2 memory).
   */
  tabSelect(index: number): void {
    if (index < 0 || index >= this.tabs.length) return;
    if (this.isOpen()) this.tabs[this.selected]!.hide();
    this.selected = index;
    this.tabButtons.forEach((button, each) => {
      button.setAttribute('aria-selected', each === index ? 'true' : 'false');
      applySettingsTabSelectedState(button, each === index);
    });
    this.content.replaceChildren(this.tabs[index]!.element);
    if (this.isOpen()) this.tabs[index]!.show();
    this.statusSync();
  }

  /**
   * Adds a tab after the built-in ones, such as the VR tab.
   *
   * @param tab Tab to add.
   */
  tabAdd(tab: DebugMenuTab): void {
    const index = this.tabs.length;
    this.tabs.push(tab);
    this.tabBar.appendChild(this.tabButtonBuild(tab, index));
  }

  /**
   * Returns the selected tab's label.
   *
   * @returns Label.
   */
  tabSelected(): string {
    return this.tabs[this.selected]!.label;
  }

  /** Refreshes the visible tab. */
  refresh(): void {
    if (!this.isOpen()) return;
    this.tabs[this.selected]!.refresh();
    this.statusSync();
  }

  /** Shows the selected tab's line in the status bar. */
  private statusSync(): void {
    this.statusBar.textContent = this.tabs[this.selected]!.status();
  }

  /** Stops updating and drops every tab. */
  override dispose(): void {
    this.timerStop();
    this.tabs.forEach((tab) => tab.dispose());
    super.dispose();
  }

  /** Builds the selected tab and starts the refresh timer. */
  protected override onAfterShow(): void {
    this.tabSelect(this.selected);
    this.timerStop();
    this.timer = setInterval(() => this.refresh(), DEBUG_MENU_REFRESH_MS);
  }

  /**
   * Lets go of the tab's contents (capture images included) and stops the
   * timer.
   */
  protected override onAfterHide(): void {
    this.timerStop();
    this.tabs[this.selected]!.hide();
  }

  /** Stops the refresh timer. */
  private timerStop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * Builds the tab bar.
   *
   * @returns Tab bar.
   */
  private tabBarBuild(): HTMLElement {
    ensureSettingsDialogStyles();
    styleSettingsTabBar(this.tabBar);
    this.tabs.forEach((tab, index) => this.tabBar.appendChild(this.tabButtonBuild(tab, index)));
    this.content.replaceChildren(this.tabs[this.selected]!.element);
    return this.tabBar;
  }

  /**
   * Builds one tab button and remembers it.
   *
   * @param tab Tab the button selects.
   * @param index Tab index.
   * @returns Button.
   */
  private tabButtonBuild(tab: DebugMenuTab, index: number): HTMLButtonElement {
    const button = document.createElement('button');
    button.textContent = tab.label;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', index === this.selected ? 'true' : 'false');
    styleSettingsTabButton(button);
    button.addEventListener('click', () => this.tabSelect(index));
    this.tabButtons.push(button);
    return button;
  }
}
