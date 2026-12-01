/** Runs work right after the current task, such as a MessageChannel message. */
export type VrFramePumpPostFrame = (run: () => void) => void;

/** First id handed out for pumped callbacks, far above browser frame ids. */
const VR_FRAME_PUMP_FIRST_ID = 1_000_000_000;

/**
 * Posts work to run right after the current task through a message channel (no
 * timer clamping), or a zero timeout where channels are missing.
 *
 * @param run Work to run.
 */
export function vrFramePumpPostFrameDefault(run: () => void): void {
  if (typeof MessageChannel !== 'function') {
    setTimeout(run, 0);
    return;
  }
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    channel.port1.close();
    run();
  };
  channel.port2.postMessage(null);
}

/**
 * Takes over window.requestAnimationFrame while a VR session runs. Headsets
 * pause or throttle browser animation frames during immersive sessions, so the
 * editor's own frame requests (CSG rebuilds, toys, resize work) are queued here
 * and run right after each headset frame was handed over, never inside it, so
 * their cost cannot delay the frame the headset shows.
 */
export class VrFramePump {
  private readonly queued = new Map<number, FrameRequestCallback>();
  private nextId = VR_FRAME_PUMP_FIRST_ID;
  private targetWindow: Window | null = null;
  private realRequest: ((callback: FrameRequestCallback) => number) | null = null;
  private realCancel: ((handle: number) => void) | null = null;
  private originalRequest: Window['requestAnimationFrame'] | null = null;
  private originalCancel: Window['cancelAnimationFrame'] | null = null;
  private flushPosted = false;
  private lastFlushMilliseconds = 0;

  /**
   * Creates a pump.
   *
   * @param postFrame Runs work right after the current task.
   * @param now Clock in milliseconds.
   */
  constructor(
    private readonly postFrame: VrFramePumpPostFrame = vrFramePumpPostFrameDefault,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /**
   * Replaces the window's animation frame functions with the pump's.
   *
   * @param targetWindow Window whose frame requests are taken over.
   */
  install(targetWindow: Window): void {
    if (this.targetWindow) return;
    this.targetWindow = targetWindow;
    this.originalRequest = targetWindow.requestAnimationFrame;
    this.originalCancel = targetWindow.cancelAnimationFrame;
    this.realRequest = targetWindow.requestAnimationFrame.bind(targetWindow);
    this.realCancel = targetWindow.cancelAnimationFrame.bind(targetWindow);
    targetWindow.requestAnimationFrame = (callback) => this.request(callback);
    targetWindow.cancelAnimationFrame = (handle) => this.cancel(handle);
  }

  /**
   * Gives the window its own animation frame functions back and hands every
   * still queued callback to them.
   */
  uninstall(): void {
    const targetWindow = this.targetWindow;
    const realRequest = this.realRequest;
    if (!targetWindow || !realRequest || !this.originalRequest || !this.originalCancel) return;
    targetWindow.requestAnimationFrame = this.originalRequest;
    targetWindow.cancelAnimationFrame = this.originalCancel;
    this.originalRequest = null;
    this.originalCancel = null;
    this.targetWindow = null;
    this.realRequest = null;
    this.realCancel = null;
    const pending = [...this.queued.values()];
    this.queued.clear();
    pending.forEach((callback) => realRequest(callback));
  }

  /**
   * Tells whether the pump currently owns the window's frame requests.
   *
   * @returns True while installed.
   */
  isInstalled(): boolean {
    return this.targetWindow !== null;
  }

  /**
   * Queues a frame callback.
   *
   * @param callback Callback.
   * @returns Handle for cancel.
   */
  request(callback: FrameRequestCallback): number {
    const id = this.nextId++;
    this.queued.set(id, callback);
    return id;
  }

  /**
   * Cancels a queued callback, or a browser frame request made before the pump
   * was installed.
   *
   * @param handle Handle.
   */
  cancel(handle: number): void {
    if (this.queued.delete(handle)) return;
    this.realCancel?.(handle);
  }

  /**
   * Arranges for the queued callbacks to run right after the current task (the
   * headset frame).
   */
  flushAfterFrame(): void {
    if (this.flushPosted) return;
    this.flushPosted = true;
    this.postFrame(() => {
      this.flushPosted = false;
      this.flush();
    });
  }

  /**
   * Runs every callback queued so far; callbacks they queue wait for the next
   * flush. A throwing callback does not stop the others.
   */
  flush(): void {
    if (this.queued.size === 0) return;
    const started = this.now();
    const batch = [...this.queued.values()];
    this.queued.clear();
    batch.forEach((callback) => this.callbackRun(callback, started));
    this.lastFlushMilliseconds = this.now() - started;
  }

  /**
   * Returns how long the last flush took.
   *
   * @returns Milliseconds.
   */
  getLastFlushMilliseconds(): number {
    return this.lastFlushMilliseconds;
  }

  /**
   * Returns how many callbacks wait for the next flush.
   *
   * @returns Count.
   */
  getQueuedCount(): number {
    return this.queued.size;
  }

  /**
   * Runs one callback, reporting instead of throwing.
   *
   * @param callback Callback.
   * @param time Frame time handed to it.
   */
  private callbackRun(callback: FrameRequestCallback, time: number): void {
    try {
      callback(time);
    } catch (error) {
      console.error('VR frame pump callback failed', error);
    }
  }
}
