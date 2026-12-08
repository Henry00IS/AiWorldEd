import { formatKeyboardCode } from './keyboard_shortcut_format.js';

/** Minimal shape of the Keyboard Map API used for layout labels. */
interface KeyboardLayoutNavigator {
  keyboard?: {
    getLayoutMap?: () => Promise<{ get: (code: string) => string | undefined }>;
    addEventListener?: (type: 'layoutchange', listener: () => void) => void;
  };
}

let layoutMap: { get: (code: string) => string | undefined } | null = null;
let layoutReady: Promise<void> | null = null;

/**
 * Reads the keyboard layout map once and again whenever the layout changes. The
 * map is only available in Chromium based browsers and desktop windows; others
 * keep the QWERTY style labels.
 *
 * @param source Navigator to read from.
 * @returns Promise that settles once the first read finished.
 */
export function keyboardLayoutLabelsReady(
  source: KeyboardLayoutNavigator | undefined = globalNavigator(),
): Promise<void> {
  if (layoutReady) return layoutReady;
  const keyboard = source?.keyboard;
  if (!keyboard?.getLayoutMap) return Promise.resolve();
  const read = (): Promise<void> =>
    keyboard
      .getLayoutMap?.()
      .then((map) => {
        layoutMap = map;
      })
      .catch(() => undefined) ?? Promise.resolve();
  keyboard.addEventListener?.('layoutchange', () => void read());
  layoutReady = read();
  return layoutReady;
}

/**
 * Returns the label printed on a physical key for the user's layout, such as A
 * for KeyQ on AZERTY, falling back to the QWERTY style label.
 *
 * @param code KeyboardEvent.code of the key position.
 * @returns Label for the key cap.
 */
export function keyboardCodeLayoutLabel(code: string): string {
  void keyboardLayoutLabelsReady();
  const printed = layoutMap?.get(code);
  if (printed && printed.length === 1) return printed.toUpperCase();
  return formatKeyboardCode(code);
}

/** Forgets the cached layout (tests). */
export function keyboardLayoutLabelsReset(): void {
  layoutMap = null;
  layoutReady = null;
}

/**
 * Returns the global navigator when there is one.
 *
 * @returns Navigator or undefined.
 */
function globalNavigator(): KeyboardLayoutNavigator | undefined {
  return typeof navigator === 'undefined' ? undefined : (navigator as unknown as KeyboardLayoutNavigator);
}
