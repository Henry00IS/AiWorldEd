import {
  VIRTUAL_LIST_SCROLLBAR_BIND_SCROLLER_CLASS,
  virtualListScrollbarBind,
  virtualListScrollbarBindStylesEnsure,
  virtualListScrollbarGutterSync,
  type VirtualListScrollbarBinding,
} from '@/ui/virtual_list/virtual_list_scrollbar_bind.js';

/** Arrow step of the Debug Menu's scrollbars, in CSS pixels. */
const DEBUG_MENU_SCROLL_STEP_PX = 24;

/**
 * A scrollable area of a Debug Menu tab with the editor's own scrollbar (the
 * one of the outliner, the chat and the texture browser) instead of the native
 * one. The bar exists only while the tab is shown.
 */
export class DebugMenuScroll {
  /** Positioned host that fills the tab and holds the scroller and its bar. */
  readonly host = document.createElement('div');
  private binding: VirtualListScrollbarBinding | null = null;

  /**
   * Wraps a scroller.
   *
   * @param scroller Element that scrolls (its padding stays, the right one
   *   makes room for the bar while the content overflows).
   * @param idlePaddingPx Right padding while nothing overflows.
   */
  constructor(
    readonly scroller: HTMLElement,
    private readonly idlePaddingPx: number,
  ) {
    this.host.style.cssText = 'position:relative;flex:1;min-height:0;min-width:0;display:flex;flex-direction:column';
    scroller.classList.add(VIRTUAL_LIST_SCROLLBAR_BIND_SCROLLER_CLASS);
    scroller.style.flex = '1';
    scroller.style.minHeight = '0';
    scroller.style.overflowY = 'auto';
    this.host.appendChild(scroller);
  }

  /** Puts the scrollbar on the area. */
  bind(): void {
    if (this.binding !== null) return this.sync();
    virtualListScrollbarBindStylesEnsure();
    this.binding = virtualListScrollbarBind(this.host, this.scroller, DEBUG_MENU_SCROLL_STEP_PX);
    this.sync();
  }

  /** Follows content that changed (after a rebuild). */
  sync(): void {
    virtualListScrollbarGutterSync(this.scroller, this.binding, this.idlePaddingPx);
  }

  /** Removes the scrollbar. */
  unbind(): void {
    this.binding?.dispose();
    this.binding = null;
  }
}
