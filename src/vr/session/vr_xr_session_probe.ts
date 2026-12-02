import { vrBreadcrumbs, type VrBreadcrumbs } from './vr_breadcrumbs.js';
import { VrXrVisibilityWatch } from './vr_xr_visibility.js';

/**
 * Failing three.js headset frames in a row after which the probe stops
 * restarting the loop.
 */
export const VR_XR_PROBE_ERROR_LIMIT = 90;

/** Browser frame deliveries written to the breadcrumbs. */
export const VR_XR_PROBE_MILESTONES: readonly number[] = [1, 10, 100];

/** Session frame functions the probe wraps. */
type VrXrFrameRequest = (callback: XRFrameRequestCallback) => number;

/**
 * Watches a headset session from the outside: how often three.js asked it for
 * frames, how many the browser delivered, focus changes and the end. A three.js
 * frame that throws is reported and its loop restarted (three.js stops asking
 * for frames after a throw).
 */
export class VrXrSessionProbe {
  private requested = 0;
  private delivered = 0;
  private errorStreak = 0;
  private errorCount = 0;
  private isEndRequested = false;
  private isWrapped = false;
  private ownDescriptor: PropertyDescriptor | undefined;
  private readonly watch: VrXrVisibilityWatch;
  private readonly onEnd = (): void => this.ended();

  /**
   * Starts watching a session (call before the renderer joins it).
   *
   * @param session Headset session.
   * @param crumbs Start-up trail.
   * @param onLongHidden Called with an explanation when the runtime keeps the
   *   session hidden.
   */
  constructor(
    private readonly session: XRSession,
    private readonly crumbs: VrBreadcrumbs = vrBreadcrumbs,
    onLongHidden?: (message: string) => void,
  ) {
    this.wrap();
    this.watch = new VrXrVisibilityWatch(session, onLongHidden, crumbs);
    session.addEventListener('end', this.onEnd);
  }

  /** Puts the counting frame request on the session instance. */
  private wrap(): void {
    const own = this.session.requestAnimationFrame as VrXrFrameRequest | undefined;
    if (typeof own !== 'function') return;
    this.ownDescriptor = Object.getOwnPropertyDescriptor(this.session, 'requestAnimationFrame');
    this.isWrapped = true;
    const request = own.bind(this.session);
    const wrapped: VrXrFrameRequest = (callback) => this.request(request, callback);
    Object.defineProperty(this.session, 'requestAnimationFrame', {
      value: wrapped,
      configurable: true,
      writable: true,
    });
  }

  /** Marks the coming end as the editor's own (Stop VR or the watchdog). */
  endRequested(): void {
    this.isEndRequested = true;
  }

  /**
   * Describes what the browser did so far, for the breadcrumbs.
   *
   * @returns Requests, deliveries, three.js errors and visibility.
   */
  summary(): string {
    const errors = this.errorCount > 0 ? `, three.js frame errors ${this.errorCount}` : '';
    return `frames asked ${this.requested}, delivered ${this.delivered}${errors}, visibility ${this.visibility()}`;
  }

  /**
   * Returns how many frames the browser delivered.
   *
   * @returns Count.
   */
  getDeliveredCount(): number {
    return this.delivered;
  }

  /** Stops watching and gives the session its own frame function back. */
  detach(): void {
    if (this.isWrapped) Reflect.deleteProperty(this.session, 'requestAnimationFrame');
    if (this.isWrapped && this.ownDescriptor)
      Object.defineProperty(this.session, 'requestAnimationFrame', this.ownDescriptor);
    this.isWrapped = false;
    this.watch.detach();
    this.session.removeEventListener('end', this.onEnd);
  }

  /**
   * Asks the browser for a frame on behalf of three.js, counting both sides.
   *
   * @param request The session's own frame request.
   * @param callback Three.js frame callback.
   * @returns Request handle.
   */
  private request(request: VrXrFrameRequest, callback: XRFrameRequestCallback): number {
    this.requested++;
    if (this.requested === 1) this.crumbs.add('page asked the session for its first frame');
    return request((time, frame) => this.deliver(request, callback, time, frame));
  }

  /**
   * Runs a delivered frame, reporting and restarting a throwing one.
   *
   * @param request The session's own frame request.
   * @param callback Three.js frame callback.
   * @param time Frame time.
   * @param frame Frame.
   */
  private deliver(request: VrXrFrameRequest, callback: XRFrameRequestCallback, time: number, frame: XRFrame): void {
    this.delivered++;
    if (VR_XR_PROBE_MILESTONES.includes(this.delivered))
      this.crumbs.add(`browser delivered XR frame ${this.delivered}`);
    try {
      callback(time, frame);
      this.errorStreak = 0;
    } catch (error) {
      this.failed(error);
      if (this.errorStreak < VR_XR_PROBE_ERROR_LIMIT) this.request(request, callback);
    }
  }

  /**
   * Reports a throwing three.js frame (the first of a streak).
   *
   * @param error What was thrown.
   */
  private failed(error: unknown): void {
    this.errorStreak++;
    this.errorCount++;
    if (this.errorStreak > 1) return;
    this.crumbs.add(`three.js headset frame failed: ${error instanceof Error ? error.message : String(error)}`);
    console.error('VR three.js headset frame failed', error);
  }

  /** Records the session's end and who ended it. */
  private ended(): void {
    const who = this.isEndRequested ? 'after the editor ended it' : 'by the browser or the VR runtime';
    this.crumbs.add(`session end event ${who} (${this.summary()})`);
  }

  /**
   * Returns the session's visibility.
   *
   * @returns Visible , "visible-blurred", "hidden" or "unknown".
   */
  private visibility(): string {
    return this.watch.state();
  }
}
