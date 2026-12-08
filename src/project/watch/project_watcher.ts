import type { ProjectFileSystem } from '@/project/fs/project_file_system.js';
import { projectScannerHidden, ProjectScanner } from '@/project/scan/project_scanner.js';
import {
  projectSnapshotDiffEmpty,
  projectSnapshotEmpty,
  type ProjectSnapshot,
  type ProjectSnapshotDiff,
} from '@/project/scan/project_snapshot.js';
import { projectSnapshotDiff } from '@/project/scan/project_snapshot_diff.js';

/** Poll interval while the tab is visible. */
export const PROJECT_WATCHER_POLL_VISIBLE_MS = 2000;

/** Poll interval while the tab is hidden. */
export const PROJECT_WATCHER_POLL_HIDDEN_MS = 15000;

/** Safety rescan interval while a native observer reports changes. */
export const PROJECT_WATCHER_OBSERVER_SAFETY_MS = 30000;

/** Delay that merges a burst of observer notifications into one rescan. */
export const PROJECT_WATCHER_OBSERVER_DEBOUNCE_MS = 250;

/** Shortest gap between two scans. */
export const PROJECT_WATCHER_SCAN_GAP_MS = 1000;

/** Longest wait that repeated empty scans stretch a poll or a rescan to. */
export const PROJECT_WATCHER_QUIET_MAXIMUM_MS = 15000;

/** How many scan durations a poll waits at least, so huge trees poll slower. */
const PROJECT_WATCHER_SCAN_COST_FACTOR = 4;

/** Receives each non-empty change with the new snapshot. */
export type ProjectWatcherListener = (diff: ProjectSnapshotDiff, snapshot: ProjectSnapshot) => void;

/** Receives scan failures (folder gone, permission revoked). */
export type ProjectWatcherErrorListener = (error: unknown) => void;

/** Tells whether the page is hidden. */
export type ProjectWatcherHidden = () => boolean;

/** Tells whether the editor window has the keyboard focus. */
export type ProjectWatcherFocused = () => boolean;

/**
 * Keeps a snapshot of a project current: a native FileSystemObserver (with a
 * slow safety rescan) where the browser has one, otherwise polling that
 * compares names, sizes and times every 2 s (15 s while the tab is hidden, and
 * never more often than a few scan durations). Scans never overlap and never
 * chain: a notification during a scan waits out the gap after it. While the
 * window is focused and scans keep finding nothing, polls stretch (2, 4, 8 s up
 * to 15 s); focusing the window, showing the tab or any change scans again at
 * once, so outside edits still appear when you come back to the editor.
 */
export class ProjectWatcher {
  private readonly fileSystem: ProjectFileSystem;
  private readonly scanner: ProjectScanner;
  private readonly listener: ProjectWatcherListener;
  private readonly hidden: ProjectWatcherHidden;
  private readonly focused: ProjectWatcherFocused;
  private quietScans: number;
  private errorListener: ProjectWatcherErrorListener;
  private current: ProjectSnapshot;
  private timer: ReturnType<typeof setTimeout> | null;
  private scanning: Promise<void> | null;
  private scanAgain: boolean;
  private scanMs: number;
  private scannedAt: number;
  private unobserve: (() => void) | null;
  private observing: boolean;
  private stopped: boolean;
  private readonly visibilityChanged: () => void;

  /**
   * Creates a watcher; {@link start} runs the first scan.
   *
   * @param fileSystem Project folder.
   * @param listener Receives changes.
   * @param hidden Tells whether the tab is hidden.
   * @param scanner Scanner.
   * @param focused Tells whether the window has the keyboard focus.
   */
  constructor(
    fileSystem: ProjectFileSystem,
    listener: ProjectWatcherListener,
    hidden: ProjectWatcherHidden = projectWatcherDocumentHidden,
    scanner: ProjectScanner = new ProjectScanner(),
    focused: ProjectWatcherFocused = projectWatcherDocumentFocused,
  ) {
    this.focused = focused;
    this.quietScans = 0;
    this.fileSystem = fileSystem;
    this.scanner = scanner;
    this.listener = listener;
    this.hidden = hidden;
    this.errorListener = () => undefined;
    this.current = projectSnapshotEmpty();
    this.timer = null;
    this.scanning = null;
    this.scanAgain = false;
    this.scanMs = 0;
    this.scannedAt = -Infinity;
    this.unobserve = null;
    this.observing = false;
    this.stopped = false;
    this.visibilityChanged = () => this.attentionFollow();
  }

  /**
   * Sets the scan failure listener.
   *
   * @param listener Receives errors.
   */
  errorListenerSet(listener: ProjectWatcherErrorListener): void {
    this.errorListener = listener;
  }

  /**
   * Returns the latest snapshot.
   *
   * @returns Snapshot.
   */
  snapshot(): ProjectSnapshot {
    return this.current;
  }

  /**
   * Returns how long the last scan took.
   *
   * @returns Milliseconds.
   */
  lastScanMs(): number {
    return this.scanMs;
  }

  /**
   * Tells whether a native observer reports changes.
   *
   * @returns True when observing.
   */
  isObserving(): boolean {
    return this.observing;
  }

  /** Scans once, then follows changes. */
  async start(): Promise<void> {
    await this.rescan();
    if (this.stopped) return;
    await this.observeStart();
    this.attentionListen(true);
    this.scheduleNext();
  }

  /** Stops following changes. */
  stop(): void {
    this.stopped = true;
    this.unobserve?.();
    this.unobserve = null;
    this.timerClear();
    this.attentionListen(false);
  }

  /**
   * Scans now (or right after a running scan) and reports the change. Counts as
   * activity, so polls return to their short interval.
   *
   * @returns Resolves after the scan.
   */
  rescan(): Promise<void> {
    this.quietScans = 0;
    if (this.scanning !== null) this.scanAgain = true;
    return this.scanNow();
  }

  /**
   * Starts a scan unless one runs, and returns the running scan.
   *
   * @returns Resolves after the scan.
   */
  private scanNow(): Promise<void> {
    if (this.scanning !== null) return this.scanning;
    this.scanning = this.scanRun().finally(() => {
      this.scanning = null;
      if (this.scanAgain && !this.stopped) {
        this.scanAgain = false;
        void this.scanNow();
      }
    });
    return this.scanning;
  }

  /** Runs one scan and reports its diff. */
  private async scanRun(): Promise<void> {
    const startedAt = Date.now();
    try {
      const next = await this.scanner.scan(this.fileSystem);
      this.scanMs = Date.now() - startedAt;
      this.scannedAt = Date.now();
      if (!this.stopped) this.snapshotAccept(next);
    } catch (error) {
      this.scannedAt = Date.now();
      if (!this.stopped) this.errorListener(error);
    }
  }

  /**
   * Replaces the snapshot and reports a non-empty diff.
   *
   * @param next New snapshot.
   */
  private snapshotAccept(next: ProjectSnapshot): void {
    const diff = projectSnapshotDiff(this.current, next);
    this.current = next;
    if (projectSnapshotDiffEmpty(diff)) {
      this.quietScans++;
      return;
    }
    this.quietScans = 0;
    this.listener(diff, next);
  }

  /** Connects the native observer where available. */
  private async observeStart(): Promise<void> {
    if (this.fileSystem.watchMode() !== 'observer') return;
    this.unobserve = await this.fileSystem.observe((paths) => this.observed(paths));
    this.observing = this.unobserve !== null;
  }

  /**
   * Schedules a rescan for observer notifications outside hidden folders.
   *
   * @param paths Changed paths, or null when unknown.
   */
  private observed(paths: readonly string[] | null): void {
    if (paths !== null && paths.every(projectWatcherPathHidden)) return;
    this.timerSet(this.waitAfterScan(PROJECT_WATCHER_OBSERVER_DEBOUNCE_MS));
  }

  /**
   * Returns how long to wait before a notification-driven scan: at least the
   * given delay, and the gap after the last scan, which grows with the scan's
   * cost and with every scan in a row that found nothing.
   *
   * @param delay Shortest wait in milliseconds.
   * @returns Milliseconds to wait.
   */
  private waitAfterScan(delay: number): number {
    const quiet = PROJECT_WATCHER_SCAN_GAP_MS * 2 ** Math.min(this.quietScans, 4);
    const gap = Math.max(
      PROJECT_WATCHER_SCAN_GAP_MS,
      this.scanMs * 2,
      Math.min(quiet, PROJECT_WATCHER_QUIET_MAXIMUM_MS),
    );
    return Math.max(delay, this.scannedAt + gap - Date.now());
  }

  /** Schedules the next poll or safety rescan. */
  private scheduleNext(): void {
    if (this.stopped) return;
    const mode = this.fileSystem.watchMode();
    if (mode === 'none') return;
    this.timerSet(Math.max(this.pollInterval(), this.scanMs * PROJECT_WATCHER_SCAN_COST_FACTOR));
  }

  /**
   * Returns the wait until the next poll or safety rescan.
   *
   * @returns Milliseconds.
   */
  private pollInterval(): number {
    if (this.observing) return PROJECT_WATCHER_OBSERVER_SAFETY_MS;
    if (this.hidden()) return PROJECT_WATCHER_POLL_HIDDEN_MS;
    if (!this.focused()) return PROJECT_WATCHER_POLL_VISIBLE_MS;
    const stretched = PROJECT_WATCHER_POLL_VISIBLE_MS * 2 ** Math.min(this.quietScans, 4);
    return Math.min(stretched, PROJECT_WATCHER_QUIET_MAXIMUM_MS);
  }

  /**
   * Replaces the pending timer.
   *
   * @param wait Milliseconds until the rescan.
   */
  private timerSet(wait: number): void {
    this.timerClear();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.timerScan();
    }, wait);
  }

  /**
   * Scans for a fired timer. A timer that fires during a scan never starts a
   * second one right behind it: it waits out the gap after that scan.
   */
  private async timerScan(): Promise<void> {
    if (this.scanning === null) {
      await this.scanNow();
      this.scheduleNext();
      return;
    }
    await this.scanning;
    if (!this.stopped) this.timerSet(this.waitAfterScan(PROJECT_WATCHER_OBSERVER_DEBOUNCE_MS));
  }

  /** Cancels the pending timer. */
  private timerClear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /**
   * Starts or stops listening for the tab or window coming back.
   *
   * @param on True to listen, false to stop.
   */
  private attentionListen(on: boolean): void {
    const method = on ? 'addEventListener' : 'removeEventListener';
    if (typeof document !== 'undefined') document[method]('visibilitychange', this.visibilityChanged);
    if (typeof window !== 'undefined') {
      window[method]('focus', this.visibilityChanged);
      window[method]('blur', this.visibilityChanged);
    }
  }

  /**
   * Rescans soon when the tab or window comes back (outside edits are likely
   * then), and returns to the shorter poll when it leaves.
   */
  private attentionFollow(): void {
    if (this.stopped || this.fileSystem.watchMode() === 'none') return;
    if (this.hidden() || !this.focused()) return this.scheduleNext();
    this.quietScans = 0;
    this.timerSet(PROJECT_WATCHER_OBSERVER_DEBOUNCE_MS);
  }
}

/**
 * Tells whether the document is hidden.
 *
 * @returns True when hidden.
 */
export function projectWatcherDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

/**
 * Tells whether the document has the keyboard focus.
 *
 * @returns True when focused.
 */
export function projectWatcherDocumentFocused(): boolean {
  return typeof document !== 'undefined' && document.hasFocus();
}

/**
 * Tells whether a changed path lies in a hidden file or folder.
 *
 * @param path Project-relative path.
 * @returns True when one segment is hidden.
 */
export function projectWatcherPathHidden(path: string): boolean {
  return path.split('/').some(projectScannerHidden);
}
