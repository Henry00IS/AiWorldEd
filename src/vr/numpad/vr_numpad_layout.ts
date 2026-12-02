import type { VrPointerPanelRect } from '@/vr/pointer/vr_pointer_panel.js';

/** What a pad key does. */
export type VrNumpadKey =
  | { kind: 'char'; char: string }
  | { kind: 'back' }
  | { kind: 'enter' }
  | { kind: 'cancel' }
  | { kind: 'nudge'; direction: -1 | 1 };

/** One pad key: what it does and its footprint on the pad (pad space). */
export interface VrNumpadButton extends VrPointerPanelRect {
  key: VrNumpadKey;
}

/** Key size, gap and height (meters). */
export const VR_NUMPAD_KEY_WIDTH = 0.078;
export const VR_NUMPAD_KEY_DEPTH = 0.062;
export const VR_NUMPAD_GAP = 0.01;
export const VR_NUMPAD_KEY_HEIGHT = 0.012;

/** Pad columns. */
const VR_NUMPAD_COLUMNS = 5;

/** Pad plate size (meters). */
export const VR_NUMPAD_WIDTH = VR_NUMPAD_COLUMNS * VR_NUMPAD_KEY_WIDTH + (VR_NUMPAD_COLUMNS - 1) * VR_NUMPAD_GAP + 0.03;
export const VR_NUMPAD_DEPTH = 0.4;

/** Display strip at the far edge (center Z and depth). */
export const VR_NUMPAD_DISPLAY_DEPTH = 0.07;
export const VR_NUMPAD_DISPLAY_Z = -VR_NUMPAD_DEPTH / 2 + 0.015 + VR_NUMPAD_DISPLAY_DEPTH / 2;

/**
 * Rows from the far edge: key, and how many columns it spans. A calculator
 * layout with the nudges on the right and Enter as the widest key.
 */
const VR_NUMPAD_ROWS: ReadonlyArray<ReadonlyArray<readonly [VrNumpadKey, number]>> = [
  [
    [{ kind: 'char', char: '7' }, 1],
    [{ kind: 'char', char: '8' }, 1],
    [{ kind: 'char', char: '9' }, 1],
    [{ kind: 'back' }, 1],
    [{ kind: 'cancel' }, 1],
  ],
  [
    [{ kind: 'char', char: '4' }, 1],
    [{ kind: 'char', char: '5' }, 1],
    [{ kind: 'char', char: '6' }, 1],
    [{ kind: 'nudge', direction: -1 }, 1],
    [{ kind: 'nudge', direction: 1 }, 1],
  ],
  [
    [{ kind: 'char', char: '1' }, 1],
    [{ kind: 'char', char: '2' }, 1],
    [{ kind: 'char', char: '3' }, 1],
    [{ kind: 'char', char: '-' }, 1],
    [{ kind: 'char', char: '.' }, 1],
  ],
  [
    [{ kind: 'char', char: '0' }, 2],
    [{ kind: 'enter' }, 3],
  ],
];

/**
 * Lays out one row of keys.
 *
 * @param row Keys and spans.
 * @param z Row center Z.
 * @returns Buttons.
 */
function vrNumpadRow(row: ReadonlyArray<readonly [VrNumpadKey, number]>, z: number): VrNumpadButton[] {
  const pitch = VR_NUMPAD_KEY_WIDTH + VR_NUMPAD_GAP;
  let column = 0;
  return row.map(([key, span]) => {
    const width = span * VR_NUMPAD_KEY_WIDTH + (span - 1) * VR_NUMPAD_GAP;
    const x = (column - (VR_NUMPAD_COLUMNS - 1) / 2) * pitch + (width - VR_NUMPAD_KEY_WIDTH) / 2;
    column += span;
    return { key, x, z, width, depth: VR_NUMPAD_KEY_DEPTH };
  });
}

/**
 * Lays out every pad key, rows running toward the player below the display.
 *
 * @returns Buttons.
 */
export function vrNumpadButtons(): VrNumpadButton[] {
  const firstZ = VR_NUMPAD_DISPLAY_Z + VR_NUMPAD_DISPLAY_DEPTH / 2 + VR_NUMPAD_GAP + VR_NUMPAD_KEY_DEPTH / 2;
  return VR_NUMPAD_ROWS.flatMap((row, index) =>
    vrNumpadRow(row, firstZ + index * (VR_NUMPAD_KEY_DEPTH + VR_NUMPAD_GAP)),
  );
}

/**
 * Returns a key's caption.
 *
 * @param key Key.
 * @param stepText Nudge step as shown (with unit).
 * @returns Caption.
 */
export function vrNumpadKeyLabel(key: VrNumpadKey, stepText: string): string {
  if (key.kind === 'char') return key.char === '-' ? '±' : key.char;
  if (key.kind === 'back') return '⌫';
  if (key.kind === 'enter') return 'Enter';
  if (key.kind === 'cancel') return 'Cancel';
  return `${key.direction < 0 ? '−' : '+'}${stepText}`;
}
