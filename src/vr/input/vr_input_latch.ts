/**
 * A held/not held signal with its press and release edges, for gestures that
 * act like buttons (pinch, fist) or buttons merged from several inputs.
 */
export class VrInputLatch {
  private isDown = false;
  private wasDown = false;

  /**
   * Takes this frame's state.
   *
   * @param isDown Whether it is held.
   */
  set(isDown: boolean): void {
    this.wasDown = this.isDown;
    this.isDown = isDown;
  }

  /**
   * Tells whether it is held.
   *
   * @returns True while held.
   */
  isHeld(): boolean {
    return this.isDown;
  }

  /**
   * Tells whether it went down this frame.
   *
   * @returns True on the press frame.
   */
  wasPressed(): boolean {
    return this.isDown && !this.wasDown;
  }

  /**
   * Tells whether it came up this frame.
   *
   * @returns True on the release frame.
   */
  wasReleased(): boolean {
    return !this.isDown && this.wasDown;
  }

  /** Lets go without a release edge. */
  reset(): void {
    this.isDown = false;
    this.wasDown = false;
  }
}
