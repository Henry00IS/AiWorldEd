import { vrBreadcrumbs, type VrBreadcrumbs } from './vr_breadcrumbs.js';

/** Longest frame step fed to the simulation (a hitch is not a teleport). */
export const VR_SESSION_MAX_STEP_SECONDS = 0.05;

/** Frame step of the first frame after the headset was inactive. */
export const VR_SESSION_RESUME_STEP_SECONDS = 1 / 90;

/**
 * The session clock, held while the headset is inactive. SteamVR hides the
 * session when the headset is put down (proximity sensor, "Pause VR when
 * headset is idle") and the browser stops delivering frames; when it is shown
 * again the time spent hidden is left out, so physics, toys, the grapple and
 * every timer carry on where they were instead of jumping.
 */
export class VrSessionPause {
  private hiddenAt: number | null = null;
  private isResumePending = false;
  private pausedSeconds = 0;
  private lastTime: number | null = null;

  /**
   * Creates a clock.
   *
   * @param crumbs Start-up trail.
   * @param now Wall clock in milliseconds.
   */
  constructor(
    private readonly crumbs: VrBreadcrumbs = vrBreadcrumbs,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /**
   * Marks the session hidden (the headset went inactive).
   *
   * @param detail What keeps running meanwhile, for the breadcrumbs.
   */
  hide(detail?: string): void {
    if (this.hiddenAt !== null) return;
    this.hiddenAt = this.now();
    this.crumbs.add(`headset inactive (session hidden${detail ? `, ${detail}` : ''})`);
  }

  /** Marks the session shown again; the next frame resumes. */
  show(): void {
    if (this.hiddenAt === null) return;
    const seconds = (this.now() - this.hiddenAt) / 1000;
    this.crumbs.add(`headset active again after ${seconds.toFixed(1)} s`);
    this.hiddenAt = null;
    this.isResumePending = true;
  }

  /**
   * Tells whether the session is hidden.
   *
   * @returns True while the headset is inactive.
   */
  isPaused(): boolean {
    return this.hiddenAt !== null;
  }

  /**
   * Advances the clock to a headset frame.
   *
   * @param time Frame time in milliseconds.
   * @returns Simulation step in seconds (capped; short on the first frame
   *   back).
   */
  step(time: number): number {
    const raw = this.lastTime === null ? 0 : Math.max(0, (time - this.lastTime) / 1000);
    this.lastTime = time;
    if (!this.isResumePending) return Math.min(VR_SESSION_MAX_STEP_SECONDS, raw);
    const step = Math.min(VR_SESSION_RESUME_STEP_SECONDS, raw);
    this.pausedSeconds += raw - step;
    return step;
  }

  /**
   * Returns the session time without the time spent hidden.
   *
   * @param time Frame time in milliseconds.
   * @returns Seconds.
   */
  nowSeconds(time: number): number {
    return time / 1000 - this.pausedSeconds;
  }

  /**
   * Tells once whether this frame is the first after the headset was inactive.
   *
   * @returns True on the first frame back.
   */
  takeResumed(): boolean {
    const isResumed = this.isResumePending;
    this.isResumePending = false;
    return isResumed;
  }
}
