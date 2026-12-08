/** Time the room probes may use in a normal frame (milliseconds). */
export const AUDIO_SPACE_FRAME_BUDGET_MS = 0.5;

/** Time the room probes may use when the last frame was slow (milliseconds). */
export const AUDIO_SPACE_SLOW_FRAME_BUDGET_MS = 0.1;

/** A frame longer than this counts as slow (milliseconds). */
export const AUDIO_SPACE_SLOW_FRAME_MS = 24;

/** Reads a millisecond clock. */
export type AudioSpaceClock = () => number;

/**
 * Strict per-frame time allowance for acoustic work that always yields to
 * editing: nothing while an edit drag is active, a sliver after a slow frame,
 * and a small fixed slice otherwise.
 */
export class AudioSpaceFrameBudget {
  private readonly clock: AudioSpaceClock;
  private readonly normalBudgetMs: number;
  private deadlineMs = 0;
  private usedSinceBeginMs = 0;
  private beganAtMs = 0;
  private allowanceMs = 0;

  /**
   * Creates a budget.
   *
   * @param clock Millisecond clock.
   * @param normalBudgetMs Allowance in a normal frame.
   */
  constructor(clock: AudioSpaceClock, normalBudgetMs: number = AUDIO_SPACE_FRAME_BUDGET_MS) {
    this.clock = clock;
    this.normalBudgetMs = normalBudgetMs;
  }

  /**
   * Starts a frame and sets its deadline.
   *
   * @param frameDeltaMs Duration of the previous frame.
   * @param editingBusy True while the user drags or transforms something.
   */
  begin(frameDeltaMs: number, editingBusy: boolean): void {
    this.beganAtMs = this.clock();
    this.usedSinceBeginMs = 0;
    this.allowanceMs = this.resolveAllowanceMs(frameDeltaMs, editingBusy);
    this.deadlineMs = this.beganAtMs + this.allowanceMs;
  }

  /**
   * Tells whether the frame is still within a leading part of its allowance, so
   * one kind of work leaves the rest of the slice to another.
   *
   * @param fraction Part of the allowance in [0, 1].
   * @returns True while before that part's end.
   */
  hasTimeLeftWithin(fraction: number): boolean {
    const now = this.clock();
    this.usedSinceBeginMs = now - this.beganAtMs;
    return now < this.beganAtMs + this.allowanceMs * fraction;
  }

  /**
   * Tells whether the current frame still has time left.
   *
   * @returns True while before the deadline.
   */
  hasTimeLeft(): boolean {
    const now = this.clock();
    this.usedSinceBeginMs = now - this.beganAtMs;
    return now < this.deadlineMs;
  }

  /**
   * Returns the time used since {@link begin}, as of the latest check.
   *
   * @returns Milliseconds used.
   */
  getUsedMs(): number {
    return this.usedSinceBeginMs;
  }

  /**
   * Chooses the allowance for a frame.
   *
   * @param frameDeltaMs Previous frame duration.
   * @param editingBusy Edit drag active.
   * @returns Allowance in milliseconds.
   */
  private resolveAllowanceMs(frameDeltaMs: number, editingBusy: boolean): number {
    if (editingBusy) {
      return 0;
    }
    if (Number.isFinite(frameDeltaMs) && frameDeltaMs > AUDIO_SPACE_SLOW_FRAME_MS) {
      return Math.min(this.normalBudgetMs, AUDIO_SPACE_SLOW_FRAME_BUDGET_MS);
    }
    return this.normalBudgetMs;
  }
}
