import { afterEach, describe, expect, it } from 'vitest';
import {
  WIDGET_SCREEN_BAR_BUTTON_CLASS,
  widgetScreenBarStyleEnsure,
  widgetScreenBarStyleText,
} from '@/editor/widgets/screen_bar/widget_screen_bar_style.js';
import { Theme } from '@/theme.js';

/**
 * Returns the screen bar style sheets of the test document.
 *
 * @returns Style elements.
 */
function sheets(): HTMLStyleElement[] {
  return [...document.head.querySelectorAll<HTMLStyleElement>('style[data-aiworlded-screen-bar-style]')];
}

afterEach(() => {
  sheets().forEach((sheet) => sheet.remove());
});

describe('widgetScreenBarStyleText', () => {
  it('sizes buttons as the tool options buttons and styles hover, pressed and disabled', () => {
    const text = widgetScreenBarStyleText();
    const button = `.${WIDGET_SCREEN_BAR_BUTTON_CLASS}`;
    expect(text).toContain(`height: ${Theme.viewportToolOptionsControlHeightPx}px`);
    expect(text).toContain(`${button}[data-icon] { width: ${Theme.viewportToolOptionsControlHeightPx}px`);
    expect(text).toContain(`${button}:hover:not(:disabled)`);
    expect(text).toContain(`${button}[aria-pressed="true"]`);
    expect(text).toContain(`${button}:disabled { opacity: 0.38`);
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe('widgetScreenBarStyleEnsure', () => {
  it('adds one style sheet however often it is called', () => {
    widgetScreenBarStyleEnsure(document);
    widgetScreenBarStyleEnsure(document);
    expect(sheets()).toHaveLength(1);
    expect(sheets()[0]?.textContent).toBe(widgetScreenBarStyleText());
  });

  it('brings an outdated style sheet up to the active theme in place', () => {
    widgetScreenBarStyleEnsure(document);
    const sheet = sheets()[0]!;
    sheet.textContent = 'old';
    widgetScreenBarStyleEnsure(document);
    expect(sheets()).toEqual([sheet]);
    expect(sheet.textContent).toBe(widgetScreenBarStyleText());
  });

  it('keeps each document its own style sheet', () => {
    const other = document.implementation.createHTMLDocument('Other');
    widgetScreenBarStyleEnsure(document);
    widgetScreenBarStyleEnsure(other);
    expect(sheets()).toHaveLength(1);
    expect(other.head.querySelectorAll('style[data-aiworlded-screen-bar-style]')).toHaveLength(1);
  });
});
