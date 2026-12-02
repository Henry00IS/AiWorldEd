import { vrBreadcrumbs, type VrBreadcrumbs } from './vr_breadcrumbs.js';
import { VR_XR_TIMERS, type VrXrFrameLoopTimers } from './vr_xr_frame_loop.js';

/** How long a hidden session waits before the editor explains it (milliseconds). */
export const VR_XR_HIDDEN_HINT_MILLISECONDS = 3000;

/** What the editor says when the runtime keeps the session hidden. */
export const VR_XR_HIDDEN_HINT =
  'The headset runtime hid the VR session. Wear the headset (or cover its proximity sensor), close the SteamVR dashboard, and in SteamVR settings turn off "Pause VR when headset is idle". VR resumes by itself once it is shown again.';

/** The page side of a visibility change: tab visibility and window focus. */
export interface VrXrPageState {
  /** Tab visibility ("visible" or "hidden"). */
  visibility(): string;
  /** Whether the browser window has focus. */
  hasFocus(): boolean;
}

/** Reads the real page. */
const VR_XR_PAGE: VrXrPageState = {
  visibility: () => (typeof document === 'undefined' ? 'unknown' : document.visibilityState),
  hasFocus: () => typeof document !== 'undefined' && document.hasFocus(),
};

/**
 * Logs every visibility change of a headset session together with the page's
 * own visibility and focus, how long a hidden spell lasted, and explains a
 * session the runtime keeps hidden (Chrome reports OpenXR's SYNCHRONIZED state,
 * which SteamVR keeps while the headset is idle, as "hidden").
 */
export class VrXrVisibilityWatch {
  private hiddenAt: number | null = null;
  private hintHandle: unknown = null;
  private readonly onChange = (): void => this.changed();

  /**
   * Starts watching.
   *
   * @param session Headset session.
   * @param onLongHidden Called with an explanation when the session stays
   *   hidden.
   * @param crumbs Start-up trail.
   * @param timers Timer functions.
   * @param now Clock in milliseconds.
   * @param page Page visibility and focus.
   */
  constructor(
    private readonly session: XRSession,
    private readonly onLongHidden: (message: string) => void = () => undefined,
    private readonly crumbs: VrBreadcrumbs = vrBreadcrumbs,
    private readonly timers: VrXrFrameLoopTimers = VR_XR_TIMERS,
    private readonly now: () => number = () => performance.now(),
    private readonly page: VrXrPageState = VR_XR_PAGE,
  ) {
    session.addEventListener('visibilitychange', this.onChange);
    this.log();
  }

  /** Stops watching. */
  detach(): void {
    this.session.removeEventListener('visibilitychange', this.onChange);
    this.hintStop();
  }

  /**
   * Returns the session's visibility.
   *
   * @returns Visible , "visible-blurred", "hidden" or "unknown".
   */
  state(): string {
    return this.session.visibilityState ?? 'unknown';
  }

  /** Handles a visibility change. */
  private changed(): void {
    this.log();
    if (this.state() === 'hidden') return this.hiddenBegin();
    if (this.hiddenAt === null) return;
    this.crumbs.add(`session shown again after ${Math.round(this.now() - this.hiddenAt)} ms hidden`);
    this.hiddenAt = null;
    this.hintStop();
  }

  /** Writes the session and page state to the breadcrumbs. */
  private log(): void {
    const focus = this.page.hasFocus() ? 'focused' : 'not focused';
    this.crumbs.add(`session visibility: ${this.state()} (page ${this.page.visibility()}, window ${focus})`);
  }

  /** Starts timing a hidden spell. */
  private hiddenBegin(): void {
    if (this.hiddenAt !== null) return;
    this.hiddenAt = this.now();
    this.hintHandle = this.timers.set(() => this.hint(), VR_XR_HIDDEN_HINT_MILLISECONDS);
  }

  /** Explains a session that stays hidden. */
  private hint(): void {
    this.hintHandle = null;
    if (this.state() !== 'hidden') return;
    this.crumbs.add(`still hidden after ${VR_XR_HIDDEN_HINT_MILLISECONDS / 1000} s: the runtime holds the session`);
    this.onLongHidden(VR_XR_HIDDEN_HINT);
  }

  /** Stops the hint timer. */
  private hintStop(): void {
    if (this.hintHandle !== null) this.timers.clear(this.hintHandle);
    this.hintHandle = null;
  }
}
