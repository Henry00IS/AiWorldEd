import type { VrPointerPanelRect } from '@/vr/pointer/vr_pointer_panel.js';

/** What a keyboard key does. */
export type VrTextpadKey =
  | { kind: 'char'; char: string }
  | { kind: 'back' }
  | { kind: 'clear' }
  | { kind: 'shift' }
  | { kind: 'enter' }
  | { kind: 'cancel' };

/** A key and where it sits on the plate. */
export interface VrTextpadButton extends VrPointerPanelRect {
  /** Key. */
  key: VrTextpadKey;
}

/** Key size and spacing (meters). */
export const VR_TEXTPAD_KEY_WIDTH = 0.046;
export const VR_TEXTPAD_KEY_DEPTH = 0.048;
export const VR_TEXTPAD_GAP = 0.007;
export const VR_TEXTPAD_KEY_HEIGHT = 0.012;

/** Keys per row. */
const VR_TEXTPAD_COLUMNS = 11;

/** Rows of keys. */
const VR_TEXTPAD_ROW_COUNT = 5;

/** Display strip depth. */
export const VR_TEXTPAD_DISPLAY_DEPTH = 0.06;

/** Plate size. */
export const VR_TEXTPAD_WIDTH =
  VR_TEXTPAD_COLUMNS * VR_TEXTPAD_KEY_WIDTH + (VR_TEXTPAD_COLUMNS - 1) * VR_TEXTPAD_GAP + 0.03;
export const VR_TEXTPAD_DEPTH =
  0.03 + VR_TEXTPAD_DISPLAY_DEPTH + VR_TEXTPAD_ROW_COUNT * (VR_TEXTPAD_KEY_DEPTH + VR_TEXTPAD_GAP) + 0.01;

/** Display strip center Z (along the far edge). */
export const VR_TEXTPAD_DISPLAY_Z = -VR_TEXTPAD_DEPTH / 2 + 0.015 + VR_TEXTPAD_DISPLAY_DEPTH / 2;

/**
 * Builds character keys from a string.
 *
 * @param chars Characters.
 * @returns Keys, one column each.
 */
function vrTextpadChars(chars: string): (readonly [VrTextpadKey, number])[] {
  return [...chars].map((char) => [{ kind: 'char', char }, 1] as const);
}

/** Rows of keys with their spans: a compact QWERTY with name-friendly symbols. */
const VR_TEXTPAD_ROWS: ReadonlyArray<ReadonlyArray<readonly [VrTextpadKey, number]>> = [
  [...vrTextpadChars('1234567890'), [{ kind: 'back' }, 1]],
  vrTextpadChars('qwertyuiop-'),
  vrTextpadChars('asdfghjkl_.'),
  [[{ kind: 'shift' }, 1], ...vrTextpadChars('zxcvbnm'), [{ kind: 'clear' }, 1], [{ kind: 'cancel' }, 2]],
  [
    [{ kind: 'char', char: ' ' }, 7],
    [{ kind: 'enter' }, 4],
  ],
];

/**
 * Lays out one row from the left edge.
 *
 * @param row Keys with spans.
 * @param z Row center Z.
 * @returns Buttons.
 */
function vrTextpadRow(row: ReadonlyArray<readonly [VrTextpadKey, number]>, z: number): VrTextpadButton[] {
  const pitch = VR_TEXTPAD_KEY_WIDTH + VR_TEXTPAD_GAP;
  let column = 0;
  return row.map(([key, span]) => {
    const width = span * VR_TEXTPAD_KEY_WIDTH + (span - 1) * VR_TEXTPAD_GAP;
    const x = (column - (VR_TEXTPAD_COLUMNS - 1) / 2) * pitch + (width - VR_TEXTPAD_KEY_WIDTH) / 2;
    column += span;
    return { key, x, z, width, depth: VR_TEXTPAD_KEY_DEPTH };
  });
}

/**
 * Lays out every key under the display.
 *
 * @returns Buttons, row by row.
 */
export function vrTextpadButtons(): VrTextpadButton[] {
  const firstZ = VR_TEXTPAD_DISPLAY_Z + VR_TEXTPAD_DISPLAY_DEPTH / 2 + VR_TEXTPAD_GAP + VR_TEXTPAD_KEY_DEPTH / 2;
  return VR_TEXTPAD_ROWS.flatMap((row, index) =>
    vrTextpadRow(row, firstZ + index * (VR_TEXTPAD_KEY_DEPTH + VR_TEXTPAD_GAP)),
  );
}

/**
 * Captions a key.
 *
 * @param key Key.
 * @param isShift Whether Shift is armed (letters show in capitals).
 * @returns Caption.
 */
export function vrTextpadKeyLabel(key: VrTextpadKey, isShift: boolean): string {
  if (key.kind === 'char') return key.char === ' ' ? 'Space' : isShift ? key.char.toUpperCase() : key.char;
  const captions: Record<Exclude<VrTextpadKey['kind'], 'char'>, string> = {
    back: '⌫',
    clear: 'Clear',
    shift: '⇧',
    enter: 'Enter',
    cancel: 'Cancel',
  };
  return captions[key.kind];
}
