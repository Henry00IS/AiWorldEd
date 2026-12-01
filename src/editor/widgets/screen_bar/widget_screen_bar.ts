import { Widget } from '@/editor/widgets/widget.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import { applyViewportToolOptionsTextButtonMetrics } from '@/tools/chrome/options/viewport_tool_options_control_style.js';
import { FloatingPanelStack } from '@/ui/floating_panel/panel_floating_stack.js';
import { UiStackLayers } from '@/ui/stack/ui_stack_layers.js';
import { ThemeCss } from '@/ui/theme/theme_ui_css_variables.js';

/** One button of a screen bar. */
export interface WidgetScreenBarButton {
  /** Stable key, passed back when the button is clicked. */
  key: string;
  /** Visible caption. */
  label: string;
  /** Hover text and accessible name. */
  title: string;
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
}

/** Gap in pixels between the bar and the bottom edge of its pane. */
const WIDGET_SCREEN_BAR_MARGIN_PX = 12;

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
    const element = doc.createElement('button');
    element.type = 'button';
    element.tabIndex = -1;
    element.textContent = button.label;
    element.title = button.title;
    element.dataset['key'] = button.key;
    element.disabled = button.disabled === true;
    element.setAttribute('aria-label', button.title);
    if (button.pressed !== undefined) element.setAttribute('aria-pressed', String(button.pressed));
    widgetScreenBarButtonStyle(element, button);
    element.addEventListener('mousedown', (event) => event.preventDefault());
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!element.disabled) this.clicked(button.key);
    });
    return button.group ? [widgetScreenBarDivider(doc), element] : [element];
  }
}

/**
 * Styles a bar button as the tool options buttons, lit while pressed and faded
 * while disabled.
 *
 * @param element Button element.
 * @param button Button.
 */
function widgetScreenBarButtonStyle(element: HTMLButtonElement, button: WidgetScreenBarButton): void {
  applyViewportToolOptionsTextButtonMetrics(element);
  if (button.pressed) element.style.background = ThemeCss.accentAlpha(0.45);
  if (button.disabled) {
    element.style.opacity = '0.45';
    element.style.cursor = 'default';
  }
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
    alignSelf: 'stretch',
    margin: '2px 3px',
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
  gap: '4px',
  padding: '4px 6px',
  boxSizing: 'border-box',
  background: ThemeCss.panelBackground,
  border: `1px solid ${ThemeCss.separatorColor}`,
  borderRadius: '8px',
  boxShadow: '0 10px 28px rgba(0, 0, 0, calc(0.55 * var(--aiworlded-shadow-strength, 1)))',
  zIndex: String(UiStackLayers.viewportChrome + 1),
  pointerEvents: 'auto',
  userSelect: 'none',
};
