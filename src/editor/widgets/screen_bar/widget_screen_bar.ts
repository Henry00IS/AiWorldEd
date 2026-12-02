import { Widget } from '@/editor/widgets/widget.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import { formatToolInstructionTooltip } from '@/tools/chrome/instruction/tool_instruction.js';
import { FloatingPanelStack } from '@/ui/floating_panel/panel_floating_stack.js';
import { UiStackLayers } from '@/ui/stack/ui_stack_layers.js';
import { ThemeCss } from '@/ui/theme/theme_ui_css_variables.js';
import { WIDGET_SCREEN_BAR_BUTTON_CLASS, widgetScreenBarStyleEnsure } from './widget_screen_bar_style.js';

/** One button of a screen bar. */
export interface WidgetScreenBarButton {
  /** Stable key, passed back when the button is clicked. */
  key: string;
  /** Visible caption, or a short name for a button with an icon. */
  label: string;
  /** Name, first line of the hover text and the accessible name. */
  title: string;
  /** Longer hover text under the name. */
  description?: string;
  /** Keys that run it, shown after the name. */
  shortcut?: string;
  /** SVG icon shown instead of the caption. */
  icon?: string;
  /** Smallest width in pixels, for a caption whose text changes. */
  minWidth?: number;
  /** Whether a toggle shows as on, or undefined for a plain button. */
  pressed?: boolean;
  /** True when the button cannot be clicked now. */
  disabled?: boolean;
  /** True when a divider comes before the button, starting a new group. */
  group?: boolean;
}

/** Buttons to show this frame and the panes they may show in. */
export interface WidgetScreenBarFrame {
  /** Interactive panes. */
  panes: readonly EditorViewportPickContext[];
  /** Buttons; none hides the bar. */
  buttons: readonly WidgetScreenBarButton[];
  /**
   * True while a drag runs in the scene: the bar then fades and lets the
   * pointer through whenever the pointer comes near it.
   */
  yielding?: boolean;
}

/** Gap in pixels between the bar and the bottom edge of its pane. */
const WIDGET_SCREEN_BAR_MARGIN_PX = 12;

/** Distance in pixels from the bar within which it steps aside for a drag. */
const WIDGET_SCREEN_BAR_YIELD_PX = 32;

/**
 * A bar of buttons floating at the bottom of the pane under the pointer, for
 * the tool in use. Its buttons are ordinary buttons: pressing one never reaches
 * the scene beneath, and a click acts at once.
 */
export abstract class WidgetScreenBar extends Widget {
  /** Bar of each document, created when first shown there. */
  private readonly bars = new Map<Document, HTMLElement>();
  /**
   * Buttons the bars show now, as text, so unchanged frames keep their
   * elements.
   */
  private shownAs = '';
  /** Pane the bar showed in last. */
  private pane: EditorViewportPickContext | null = null;

  /**
   * Returns the buttons to show this frame.
   *
   * @returns Panes and buttons.
   */
  protected abstract frameRead(): WidgetScreenBarFrame;

  /**
   * Acts on a click on a button.
   *
   * @param key Key of the clicked button.
   */
  protected abstract clicked(key: string): void;

  /** Shows the bar in the pane under the pointer, or hides it. */
  override onRender(): void {
    const frame = this.visible ? this.frameRead() : { panes: [], buttons: [] };
    const pane = frame.buttons.length > 0 ? this.paneChosen(frame.panes) : null;
    this.pane = pane;
    for (const bar of this.bars.values()) bar.style.display = 'none';
    if (!pane) return;
    const bar = this.barOf(pane.pickElement.ownerDocument);
    this.fill(bar, frame.buttons);
    widgetScreenBarPlace(bar, pane);
    const near = frame.yielding === true && this.pointerNear(bar);
    widgetScreenBarYield(bar, near);
  }

  /**
   * Returns whether the pointer is over a bar or close to it.
   *
   * @param bar Bar element.
   * @returns True when near.
   */
  private pointerNear(bar: HTMLElement): boolean {
    const x = this.editor?.lastPointerClientX ?? Number.NaN;
    const y = this.editor?.lastPointerClientY ?? Number.NaN;
    const rect = bar.getBoundingClientRect();
    const reach = WIDGET_SCREEN_BAR_YIELD_PX;
    return x >= rect.left - reach && x <= rect.right + reach && y >= rect.top - reach && y <= rect.bottom + reach;
  }

  /** Removes the bars when the owning tool is left. */
  override onDeactivate(): void {
    this.dispose();
    super.onDeactivate();
  }

  /** Removes every bar. */
  dispose(): void {
    for (const bar of this.bars.values()) {
      FloatingPanelStack.unregisterPointerBlockSurface(bar);
      bar.remove();
    }
    this.bars.clear();
    this.shownAs = '';
    this.pane = null;
  }

  /**
   * Returns the pane to show the bar in: the one under the pointer, else the
   * one it showed in, else the first.
   *
   * @param panes Interactive panes.
   * @returns Pane, or null without panes.
   */
  private paneChosen(panes: readonly EditorViewportPickContext[]): EditorViewportPickContext | null {
    const x = this.editor?.lastPointerClientX ?? Number.NaN;
    const y = this.editor?.lastPointerClientY ?? Number.NaN;
    const under = panes.find((pane) => widgetScreenBarPaneHas(pane, x, y));
    const kept = panes.find((pane) => pane.pickElement === this.pane?.pickElement);
    return under ?? kept ?? panes[0] ?? null;
  }

  /**
   * Returns the bar of a document, creating it the first time.
   *
   * @param doc Document of a pane.
   * @returns Bar element.
   */
  private barOf(doc: Document): HTMLElement {
    const existing = this.bars.get(doc);
    if (existing) return existing;
    const bar = doc.createElement('div');
    bar.setAttribute('role', 'toolbar');
    Object.assign(bar.style, WIDGET_SCREEN_BAR_STYLE);
    doc.body.append(bar);
    FloatingPanelStack.registerPointerBlockSurface(bar);
    this.bars.set(doc, bar);
    this.shownAs = '';
    return bar;
  }

  /**
   * Puts the buttons in a bar, rebuilding it only when they changed.
   *
   * @param bar Bar element.
   * @param buttons Buttons.
   */
  private fill(bar: HTMLElement, buttons: readonly WidgetScreenBarButton[]): void {
    const as = JSON.stringify(buttons);
    bar.style.display = 'flex';
    widgetScreenBarStyleEnsure(bar.ownerDocument);
    if (as === this.shownAs && bar.childElementCount > 0) return;
    this.shownAs = as;
    bar.replaceChildren(...buttons.flatMap((button) => this.buttonElements(bar.ownerDocument, button)));
  }

  /**
   * Creates the elements of one button: a divider first when it starts a group,
   * then the button.
   *
   * @param doc Document of the bar.
   * @param button Button.
   * @returns Elements.
   */
  private buttonElements(doc: Document, button: WidgetScreenBarButton): HTMLElement[] {
    const element = widgetScreenBarButtonCreate(doc, button);
    element.addEventListener('mousedown', (event) => event.preventDefault());
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!element.disabled) this.clicked(button.key);
    });
    return button.group ? [widgetScreenBarDivider(doc), element] : [element];
  }
}

/**
 * Creates the element of one bar button, styled as the tool options buttons: an
 * icon or a caption, hover text naming it with its keys, lit while pressed and
 * faded while disabled.
 *
 * @param doc Document of the bar.
 * @param button Button.
 * @returns Button element.
 */
function widgetScreenBarButtonCreate(doc: Document, button: WidgetScreenBarButton): HTMLButtonElement {
  const element = doc.createElement('button');
  element.type = 'button';
  element.tabIndex = -1;
  element.className = WIDGET_SCREEN_BAR_BUTTON_CLASS;
  if (button.icon) element.innerHTML = button.icon;
  else element.textContent = button.label;
  if (button.icon) element.dataset['icon'] = 'true';
  if (button.minWidth) element.style.minWidth = `${button.minWidth}px`;
  element.title = formatToolInstructionTooltip({ ...button, description: button.description ?? '' });
  element.dataset['key'] = button.key;
  element.disabled = button.disabled === true;
  element.setAttribute('aria-label', button.title);
  if (button.shortcut) element.setAttribute('aria-keyshortcuts', button.shortcut);
  if (button.pressed !== undefined) element.setAttribute('aria-pressed', String(button.pressed));
  return element;
}

/**
 * Fades a bar and lets the pointer through it while it steps aside for a drag,
 * or shows it as usual.
 *
 * @param bar Bar element.
 * @param yielding Whether it steps aside.
 */
function widgetScreenBarYield(bar: HTMLElement, yielding: boolean): void {
  bar.style.opacity = yielding ? '0.15' : '';
  bar.style.pointerEvents = yielding ? 'none' : 'auto';
  if (yielding) bar.dataset['yielding'] = 'true';
  else delete bar.dataset['yielding'];
}

/**
 * Creates the thin divider between two groups of buttons.
 *
 * @param doc Document of the bar.
 * @returns Divider element.
 */
function widgetScreenBarDivider(doc: Document): HTMLElement {
  const divider = doc.createElement('div');
  divider.dataset['divider'] = 'true';
  Object.assign(divider.style, {
    width: '1px',
    height: '16px',
    flex: '0 0 auto',
    margin: '0 3px',
    background: ThemeCss.separatorColor,
  });
  return divider;
}

/**
 * Centres a bar at the bottom of a pane, no wider than the pane.
 *
 * @param bar Bar element.
 * @param pane Pane.
 */
function widgetScreenBarPlace(bar: HTMLElement, pane: EditorViewportPickContext): void {
  const rect = pane.pickElement.getBoundingClientRect();
  const height = bar.ownerDocument.defaultView?.innerHeight ?? rect.bottom;
  bar.style.left = `${rect.left + rect.width / 2}px`;
  bar.style.bottom = `${Math.max(0, height - rect.bottom) + WIDGET_SCREEN_BAR_MARGIN_PX}px`;
  bar.style.maxWidth = `${Math.max(0, rect.width - 2 * WIDGET_SCREEN_BAR_MARGIN_PX)}px`;
}

/**
 * Returns whether a client point is over a pane.
 *
 * @param pane Pane.
 * @param x Client X.
 * @param y Client Y.
 * @returns True inside the pane.
 */
function widgetScreenBarPaneHas(pane: EditorViewportPickContext, x: number, y: number): boolean {
  const rect = pane.pickElement.getBoundingClientRect();
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/** Inline style of a bar, matching the tool options bar. */
const WIDGET_SCREEN_BAR_STYLE: Partial<CSSStyleDeclaration> = {
  position: 'fixed',
  transform: 'translateX(-50%)',
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  alignItems: 'center',
  width: 'max-content',
  gap: '4px',
  padding: '4px 6px',
  boxSizing: 'border-box',
  background: ThemeCss.panelBackground,
  border: `1px solid ${ThemeCss.separatorColor}`,
  borderRadius: '8px',
  boxShadow: '0 10px 28px rgba(0, 0, 0, calc(0.55 * var(--aiworlded-shadow-strength, 1)))',
  zIndex: String(UiStackLayers.viewportChrome + 1),
  transition: 'opacity 120ms ease',
  pointerEvents: 'auto',
  userSelect: 'none',
};
