/** Longest text the keyboard takes. */
export const VR_TEXTPAD_MAX_LENGTH = 64;

/** A text field the VR keyboard can type into, such as an object's name. */
export interface VrTextField {
  /**
   * Stable id (the key lights the field's tile while the keyboard is open on
   * it).
   */
  key: string;
  /** Name shown on the display. */
  title: string;
  /** Reads the current text, or null when there is nothing to edit. */
  read: () => string | null;
  /** Writes the typed text (one undo step, as the desktop does). */
  commit: (text: string) => void;
}

/**
 * The text being typed: starts from the field's text with the cursor at the
 * end; Shift capitalizes the next letter only.
 */
export class VrTextEntry {
  private text = '';
  private isShift = false;

  /**
   * Starts over from a text.
   *
   * @param text Field text.
   */
  reset(text: string): void {
    this.text = text.slice(0, VR_TEXTPAD_MAX_LENGTH);
    this.isShift = false;
  }

  /**
   * Types a character (capitalized once after Shift).
   *
   * @param char Character.
   */
  type(char: string): void {
    if (this.text.length >= VR_TEXTPAD_MAX_LENGTH) return;
    this.text += this.isShift ? char.toUpperCase() : char;
    this.isShift = false;
  }

  /** Deletes the last character. */
  backspace(): void {
    this.text = this.text.slice(0, -1);
  }

  /** Deletes everything. */
  clear(): void {
    this.text = '';
  }

  /** Arms or disarms Shift for the next letter. */
  shiftToggle(): void {
    this.isShift = !this.isShift;
  }

  /**
   * Returns whether Shift is armed.
   *
   * @returns True while armed.
   */
  getIsShift(): boolean {
    return this.isShift;
  }

  /**
   * Returns the typed text.
   *
   * @returns Text.
   */
  getText(): string {
    return this.text;
  }
}

/**
 * Returns the name to write on Enter, as the desktop's inline rename does:
 * trimmed, and the original name when the result is empty.
 *
 * @param typed Typed text.
 * @param original Field text when the keyboard opened.
 * @returns Name to write.
 */
export function vrTextCommitValue(typed: string, original: string): string {
  return typed.trim() || original;
}
