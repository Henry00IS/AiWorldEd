/** Length of the window the frame figures are summed over. */
const VR_FRAME_STATS_WINDOW_MILLISECONDS = 1000;

/** Frame timing figures shown in the Debug Menu. */
export interface VrFrameStatsSnapshot {
  /** Headset frames per second over the last window. */
  framesPerSecond: number;
  /** Longest work inside one headset frame over the last window. */
  frameWorkMaxMilliseconds: number;
  /** Average work inside a headset frame over the last window. */
  frameWorkAverageMilliseconds: number;
  /** Longest deferred work run between headset frames over the last window. */
  deferredWorkMaxMilliseconds: number;
  /** Frames whose work exceeded the headset's frame budget. */
  slowFrames: number;
}

/**
 * Collects headset frame timing: how much work each frame did, how much work
 * ran between frames, and how often frames came. Figures roll over every
 * second.
 */
export class VrFrameStats {
  private windowStart: number | null = null;
  private frames = 0;
  private workSum = 0;
  private workMax = 0;
  private deferredMax = 0;
  private slow = 0;
  private lastFrameAt: number | null = null;
  private budgetMilliseconds = 1000 / 72;
  private published: VrFrameStatsSnapshot = {
    framesPerSecond: 0,
    frameWorkMaxMilliseconds: 0,
    frameWorkAverageMilliseconds: 0,
    deferredWorkMaxMilliseconds: 0,
    slowFrames: 0,
  };

  /**
   * Records one headset frame.
   *
   * @param startedAt When the frame's work began (milliseconds).
   * @param workMilliseconds How long its work took.
   * @param deferredMilliseconds How long the last deferred batch took.
   */
  frameRecord(startedAt: number, workMilliseconds: number, deferredMilliseconds: number): void {
    this.budgetLearn(startedAt);
    this.windowStart ??= startedAt;
    this.frames++;
    this.workSum += workMilliseconds;
    this.workMax = Math.max(this.workMax, workMilliseconds);
    this.deferredMax = Math.max(this.deferredMax, deferredMilliseconds);
    if (workMilliseconds > this.budgetMilliseconds) this.slow++;
    if (startedAt - this.windowStart >= VR_FRAME_STATS_WINDOW_MILLISECONDS) this.publish(startedAt);
  }

  /**
   * Returns the figures of the last full window.
   *
   * @returns Snapshot.
   */
  snapshot(): VrFrameStatsSnapshot {
    return this.published;
  }

  /**
   * Learns the headset's frame budget from the time between frames (a frame
   * that came late does not shrink it).
   *
   * @param startedAt When this frame began.
   */
  private budgetLearn(startedAt: number): void {
    const last = this.lastFrameAt;
    this.lastFrameAt = startedAt;
    if (last === null) return;
    const interval = startedAt - last;
    if (interval > 4 && interval < this.budgetMilliseconds) this.budgetMilliseconds = interval;
  }

  /**
   * Publishes the window's figures and starts the next window.
   *
   * @param now Current time.
   */
  private publish(now: number): void {
    const seconds = Math.max(1e-3, (now - (this.windowStart ?? now)) / 1000);
    this.published = {
      framesPerSecond: this.frames / seconds,
      frameWorkMaxMilliseconds: this.workMax,
      frameWorkAverageMilliseconds: this.frames > 0 ? this.workSum / this.frames : 0,
      deferredWorkMaxMilliseconds: this.deferredMax,
      slowFrames: this.slow,
    };
    this.windowStart = now;
    this.frames = 0;
    this.workSum = 0;
    this.workMax = 0;
    this.deferredMax = 0;
    this.slow = 0;
  }
}
