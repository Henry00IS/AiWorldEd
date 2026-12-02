/** Runs work right after the current task, such as a MessageChannel message. */
export type VrFramePumpPostFrame = (run: () => void) => void;

/** First id handed out for pumped callbacks, far above browser frame ids. */
const VR_FRAME_PUMP_FIRST_ID = 1_000_000_000;

/**
 * Deferred editor work longer than this (milliseconds) is heavy: the pump then
 * holds the editor's frame callbacks back for a few headset frames, so one slow
 * job (a live CSG rebuild during a drag) costs one headset frame in several
 * instead of every frame.
 */
export const VR_FRAME_PUMP_HEAVY_MILLISECONDS = 4;

/**
 * Most headset frames the editor's frame callbacks are held back after heavy
 * work.
 */
export const VR_FRAME_PUMP_MAX_HOLD_FRAMES = 6;

/**
 * Without a headset flush for this long (milliseconds) the editor's frame
 * callbacks run on the window's own frames instead, so a stalled or late XR
 * clock never freezes the editor.
 */
export const VR_FRAME_PUMP_STALL_MILLISECONDS = 100;

/**
 * Builds a poster that runs work right after the current task through one
 * reused message channel (no timer clamping, no allocation per frame), or a
 * zero timeout where channels are missing.
 *
 * @returns Poster.
 */
export function vrFramePumpPostFrameCreate(): VrFramePumpPostFrame {
  if (typeof MessageChannel !== 'function') return (run) => void setTimeout(run, 0);
  const channel = new MessageChannel();
  let pending: (() => void) | null = null;
  channel.port1.onmessage = () => {
    const run = pending;
    pending = null;
    run?.();
  };
  return (run) => {
    pending = run;
    channel.port2.postMessage(null);
  };
}

/**
 * Number of headset frames to hold the editor's frame callbacks back after a
 * flush that took some time.
 *
 * @param milliseconds Flush time.
 * @returns Frames to skip (0 when the flush was light).
 */
export function vrFramePumpHoldFrames(milliseconds: number): number {
  if (milliseconds <= VR_FRAME_PUMP_HEAVY_MILLISECONDS) return 0;
  return Math.min(VR_FRAME_PUMP_MAX_HOLD_FRAMES, Math.ceil(milliseconds / VR_FRAME_PUMP_HEAVY_MILLISECONDS) - 1);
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
  private readonly batch: FrameRequestCallback[] = [];
  private readonly batchPush = (callback: FrameRequestCallback): void => {
    this.batch.push(callback);
  };
  private nextId = VR_FRAME_PUMP_FIRST_ID;
  private targetWindow: Window | null = null;
  private realRequest: ((callback: FrameRequestCallback) => number) | null = null;
  private realCancel: ((handle: number) => void) | null = null;
  private originalRequest: Window['requestAnimationFrame'] | null = null;
  private originalCancel: Window['cancelAnimationFrame'] | null = null;
  private flushPosted = false;
  private lastFlushAt = 0;
  private realTickId: number | null = null;
  private isRealTickArming = false;
  private isBatchRunning = false;
  private isClockCoupled = false;
  private readonly realTick = (): void => {
    this.realTickId = null;
    if (this.queued.size === 0) return;
    const isFlowing = this.now() - this.lastFlushAt < VR_FRAME_PUMP_STALL_MILLISECONDS;
    if (isFlowing && !this.isClockCoupled) return this.realTickArm();
    this.callbacksRun();
  };
  private lastFlushMilliseconds = 0;
  private holdFrames = 0;
  private heldFrameCount = 0;
  private readonly tasks: (() => void)[] = [];
  private readonly taskBatch: (() => void)[] = [];
  private readonly flushRun = (): void => {
    this.flushPosted = false;
    this.flush();
  };

  /**
   * Creates a pump.
   *
   * @param postFrame Runs work right after the current task.
   * @param now Clock in milliseconds.
   */
  constructor(
    private readonly postFrame: VrFramePumpPostFrame = vrFramePumpPostFrameCreate(),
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
    this.lastFlushAt = this.now();
  }

  /**
   * Runs the waiting tasks, gives the window its own animation frame functions
   * back and hands every still queued callback to them.
   */
  uninstall(): void {
    this.tasksRun();
    const targetWindow = this.targetWindow;
    const realRequest = this.realRequest;
    if (!targetWindow || !realRequest || !this.originalRequest || !this.originalCancel) return;
    if (this.realTickId !== null) this.realCancel?.(this.realTickId);
    this.realTickId = null;
    this.isClockCoupled = false;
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
   * Tells whether the XR clock was found riding on window frames.
   *
   * @returns True after a headset frame arrived inside a pump callback.
   */
  isClockCoupledToWindow(): boolean {
    return this.isClockCoupled;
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
    this.realTickArm();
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
   * headset frame). A headset frame that arrives from inside one of the pump's
   * own callbacks means the XR clock rides on window frames (a WebXR polyfill
   * or emulator); the pump then runs callbacks on real window frames only, so
   * the two clocks cannot drive each other in a tight loop.
   */
  flushAfterFrame(): void {
    if (this.isBatchRunning) this.isClockCoupled = true;
    if (this.flushPosted) return;
    this.flushPosted = true;
    this.postFrame(this.flushRun);
  }

  /**
   * Queues work for right after the current headset frame, ahead of the
   * editor's frame callbacks and never held back (laser clicks, tool runs).
   *
   * @param task Work.
   */
  afterFrame(task: () => void): void {
    this.tasks.push(task);
  }

  /**
   * Runs the queued tasks, then every frame callback queued so far unless heavy
   * work just ran; callbacks they queue wait for the next flush. A throwing
   * callback does not stop the others.
   */
  flush(): void {
    this.lastFlushAt = this.now();
    this.tasksRun();
    if (this.queued.size === 0 || this.isClockCoupled) return;
    if (this.holdFrames > 0) {
      this.holdFrames--;
      this.heldFrameCount++;
      return;
    }
    this.callbacksRun();
  }

  /**
   * Asks the window for one real frame that runs the queued callbacks if
   * headset flushes stop (see VR_FRAME_PUMP_STALL_MILLISECONDS). A patched
   * window function that calls back into the pump cannot recurse.
   */
  private realTickArm(): void {
    if (this.realTickId !== null || this.isRealTickArming || !this.realRequest) return;
    this.isRealTickArming = true;
    try {
      this.realTickId = this.realRequest(this.realTick);
    } finally {
      this.isRealTickArming = false;
    }
  }

  /** Runs every frame callback queued so far and measures the batch. */
  private callbacksRun(): void {
    this.isBatchRunning = true;
    try {
      this.batchRun();
    } finally {
      this.isBatchRunning = false;
    }
  }

  /** Moves the queued callbacks into a batch and runs it. */
  private batchRun(): void {
    const started = this.now();
    const batch = this.batch;
    this.queued.forEach(this.batchPush);
    this.queued.clear();
    for (let index = 0; index < batch.length; index++) {
      const callback = batch[index];
      if (callback) this.callbackRun(callback, started);
    }
    batch.length = 0;
    this.lastFlushMilliseconds = this.now() - started;
    this.holdFrames = vrFramePumpHoldFrames(this.lastFlushMilliseconds);
  }

  /** Runs the tasks queued so far, in order. */
  private tasksRun(): void {
    if (this.tasks.length === 0) return;
    this.taskBatch.push(...this.tasks);
    this.tasks.length = 0;
    for (const task of this.taskBatch) this.taskRun(task);
    this.taskBatch.length = 0;
  }

  /**
   * Runs one task, reporting instead of throwing.
   *
   * @param task Task.
   */
  private taskRun(task: () => void): void {
    try {
      task();
    } catch (error) {
      console.error('VR deferred task failed', error);
    }
  }

  /**
   * Returns how many headset frames held the editor's callbacks back after
   * heavy work, since the session started.
   *
   * @returns Count.
   */
  getHeldFrameCount(): number {
    return this.heldFrameCount;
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
