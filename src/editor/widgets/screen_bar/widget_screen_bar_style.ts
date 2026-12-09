import { Theme } from '@/theme.js';
import { getActiveUiThemePalette } from '@/ui/theme/theme_ui_palette.js';

/** Class of every screen bar button. */
export const WIDGET_SCREEN_BAR_BUTTON_CLASS = 'aiworlded-screen-bar-button';

/** Marks the screen bar style sheet of a document. */
const WIDGET_SCREEN_BAR_STYLE_ATTRIBUTE = 'data-aiworlded-screen-bar-style';

/**
 * Returns the style sheet of screen bar buttons in the active theme: the
 * metrics of the tool options buttons, a hover fill, the selected tool look
 * while pressed, and a faded look while disabled.
 *
 * @returns CSS text.
 */
export function widgetScreenBarStyleText(): string {
  const palette = getActiveUiThemePalette();
  const size = Theme.viewportToolOptionsControlHeightPx;
  const button = `.${WIDGET_SCREEN_BAR_BUTTON_CLASS}`;
  return `
${button} { box-sizing: border-box; height: ${size}px; min-width: ${size}px; margin: 0; padding: 0 7px; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; border: 1px solid ${palette.controlBorderColor}; border-radius: 4px; background: ${palette.controlBackground}; color: ${palette.controlTextColor}; font: 500 11px/1 ${Theme.uiFontFamily}; font-variant-numeric: tabular-nums; white-space: nowrap; cursor: pointer; transition: background-color 90ms ease, border-color 90ms ease; }
${button}[data-icon] { width: ${size}px; padding: 0; }
${button}:hover:not(:disabled):not([aria-pressed="true"]) { background: ${palette.controlHoverBackground}; }
${button}:active:not(:disabled) { filter: brightness(0.9); }
${button}[aria-pressed="true"] { background: ${palette.dialogTabActiveBackground}; border-color: ${palette.selectionBorderColor}; color: ${palette.dialogTabActiveTextColor}; }
${button}:disabled { opacity: 0.38; cursor: default; }
`;
}

/**
 * Puts the screen bar style sheet in a document, or brings it up to the active
 * theme.
 *
 * @param doc Document of a bar.
 */
export function widgetScreenBarStyleEnsure(doc: Document): void {
  const text = widgetScreenBarStyleText();
  const existing = doc.head.querySelector<HTMLStyleElement>(`style[${WIDGET_SCREEN_BAR_STYLE_ATTRIBUTE}]`);
  if (existing?.textContent === text) return;
  const style = existing ?? doc.createElement('style');
  style.setAttribute(WIDGET_SCREEN_BAR_STYLE_ATTRIBUTE, '1');
  style.textContent = text;
  if (!existing) doc.head.append(style);
}
