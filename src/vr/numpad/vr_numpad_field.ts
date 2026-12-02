/**
 * A number the pad edits: an Inspector transform axis or a modifier setting.
 * Reading and writing go through the editor, and every write is one undo step.
 */
export interface VrNumpadField {
  /** Stable key (two fields with the same key are the same field). */
  key: string;
  /** Caption shown on the pad, such as "Position X". */
  title: string;
  /**
   * Reads the current value.
   *
   * @returns Value, or null when nothing is selected or the field is gone.
   */
  read: () => number | null;
  /**
   * Writes a value (one undo step).
   *
   * @param value New value.
   */
  commit: (value: number) => void;
  /**
   * Returns the nudge step (the grid snap step for the field's unit).
   *
   * @returns Step, above zero.
   */
  step: () => number;
  /** Unit shown after the value, such as "°" or " m". */
  unit?: string;
  /** True rounds to whole numbers. */
  integer?: boolean;
  /** Inclusive minimum. */
  min?: number;
  /** Inclusive maximum. */
  max?: number;
}

/** Most characters the pad takes. */
const VR_NUMPAD_MAX_CHARS = 12;

/**
 * Formats a value for the pad: at most four decimals, no trailing zeros.
 *
 * @param value Value.
 * @returns Text.
 */
export function vrNumpadFormat(value: number): string {
  const rounded = Math.round(value * 10000) / 10000;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * Brings a value into a field's range and precision.
 *
 * @param field Field.
 * @param value Value.
 * @returns Clamped (and for whole-number fields rounded) value.
 */
export function vrNumpadClamp(field: Pick<VrNumpadField, 'integer' | 'min' | 'max'>, value: number): number {
  let next = field.integer ? Math.round(value) : value;
  if (field.min !== undefined) next = Math.max(field.min, next);
  if (field.max !== undefined) next = Math.min(field.max, next);
  return next;
}

/**
 * Moves a value one grid step up or down, landing on the step's grid (as the
 * desktop's snapped arrow keys do).
 *
 * @param value Value.
 * @param step Step, above zero.
 * @param direction -1 or 1.
 * @returns Next value.
 */
export function vrNumpadNudge(value: number, step: number, direction: number): number {
  const units = value / step;
  const snapped = Math.abs(units - Math.round(units)) < 1e-6 ? Math.round(units) : units;
  const next = direction > 0 ? Math.floor(snapped) + 1 : Math.ceil(snapped) - 1;
  return Math.round(next * step * 1e6) / 1e6;
}

/**
 * What is typed on the pad. Until the first key the pad shows the field's
 * value; the first digit replaces it, as typing into a selected field does.
 */
export class VrNumpadEntry {
  private text = '';
  private isTyped = false;

  /** Forgets what was typed (the pad shows the field's value again). */
  reset(): void {
    this.text = '';
    this.isTyped = false;
  }

  /**
   * Types a character: a digit, "." or "-" (which flips the sign).
   *
   * @param key Character.
   */
  type(key: string): void {
    if (!this.isTyped) this.text = '';
    this.isTyped = true;
    if (key === '-') return this.signFlip();
    if (key === '.' && this.text.includes('.')) return;
    if (this.text.length >= VR_NUMPAD_MAX_CHARS) return;
    const isBare = this.text === '' || this.text === '-';
    this.text += key === '.' && isBare ? '0.' : key;
  }

  /** Deletes the last typed character (or clears the shown value). */
  backspace(): void {
    this.text = this.isTyped ? this.text.slice(0, -1) : '';
    this.isTyped = true;
  }

  /**
   * Returns the typed value.
   *
   * @returns Value, or null when nothing parsable was typed.
   */
  value(): number | null {
    if (!this.isTyped) return null;
    const value = Number.parseFloat(this.text);
    return Number.isFinite(value) ? value : null;
  }

  /**
   * Returns what the pad shows.
   *
   * @param current Field value when nothing was typed.
   * @returns Text.
   */
  display(current: number | null): string {
    if (this.isTyped) return this.text;
    return current === null ? '—' : vrNumpadFormat(current);
  }

  /**
   * Tells whether anything was typed.
   *
   * @returns True after the first key.
   */
  getIsTyped(): boolean {
    return this.isTyped;
  }

  /** Flips the leading minus sign. */
  private signFlip(): void {
    this.text = this.text.startsWith('-') ? this.text.slice(1) : `-${this.text}`;
  }
}
