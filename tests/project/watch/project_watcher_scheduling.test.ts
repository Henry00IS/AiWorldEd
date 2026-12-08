import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectFileSystemHandle } from '@/project/fs/project_file_system_handle.js';
import { ProjectScanner } from '@/project/scan/project_scanner.js';
import type { ProjectFileSystem } from '@/project/fs/project_file_system.js';
import type { ProjectSnapshot, ProjectSnapshotDiff } from '@/project/scan/project_snapshot.js';
import {
  PROJECT_WATCHER_POLL_VISIBLE_MS,
  PROJECT_WATCHER_QUIET_MAXIMUM_MS,
  ProjectWatcher,
} from '@/project/watch/project_watcher.js';
import { ProjectMockDirectoryHandle } from '../fs/project_mock_directory_handle.js';

/** Scan cost simulated per folder listing, in milliseconds. */
const FOLDER_LIST_MS = 100;

/** Scanner that counts scans, folder listings, stat reads and overlap. */
class CountingScanner extends ProjectScanner {
  scans = 0;
  running = 0;
  peak = 0;
  statReads = 0;

  /**
   * Scans while counting.
   *
   * @param fileSystem Project folder.
   * @returns Snapshot.
   */
  override async scan(fileSystem: ProjectFileSystem): Promise<ProjectSnapshot> {
    this.scans++;
    this.running++;
    this.peak = Math.max(this.peak, this.running);
    const counted: ProjectFileSystem = Object.create(fileSystem, {
      directoryList: {
        value: async (path: string, wanted: (name: string) => boolean) => {
          await new Promise((resolve) => setTimeout(resolve, FOLDER_LIST_MS));
          const entries = await fileSystem.directoryList(path, wanted);
          this.statReads += entries.filter((entry) => entry.size !== undefined).length;
          return entries;
        },
      },
    });
    try {
      return await super.scan(counted);
    } finally {
      this.running--;
    }
  }
}

/** Fake FileSystemObserver that tests can fire. */
class FakeObserver {
  static last: FakeObserver | null = null;
  readonly callback: (records: unknown[]) => void;

  /**
   * Creates the observer.
   *
   * @param callback Receives records.
   */
  constructor(callback: (records: unknown[]) => void) {
    this.callback = callback;
    FakeObserver.last = this;
  }

  /** Starts observing (no-op). */
  async observe(): Promise<void> {}

  /** Stops observing (no-op). */
  disconnect(): void {}

  /**
   * Reports one modified path.
   *
   * @param path Changed path.
   */
  fire(path: string): void {
    this.callback([{ type: 'modified', relativePathComponents: path.split('/'), relativePathMovedFrom: null }]);
  }
}

/**
 * Builds a watcher over a mock project of several folders and files.
 *
 * @param focused Whether the window has focus.
 * @returns Parts of the fixture.
 */
function fixtureCreate(focused: () => boolean) {
  const root = new ProjectMockDirectoryHandle('game');
  for (let index = 0; index < 5; index++) root.put(`pics/set${index}/p${index}.png`, 'x');
  const diffs: ProjectSnapshotDiff[] = [];
  const scanner = new CountingScanner();
  const fileSystem = new ProjectFileSystemHandle(root.asHandle());
  const watcher = new ProjectWatcher(
    fileSystem,
    (diff) => diffs.push(diff),
    () => false,
    scanner,
    focused,
  );
  return { root, watcher, diffs, scanner };
}

/**
 * Starts a watcher whose first scan takes simulated time.
 *
 * @param watcher Watcher to start.
 */
async function startWatcher(watcher: ProjectWatcher): Promise<void> {
  const started = watcher.start();
  await vi.advanceTimersByTimeAsync(2000);
  await started;
}

describe('ProjectWatcher scheduling', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as { FileSystemObserver?: unknown }).FileSystemObserver;
  });

  it('never overlaps or chains scans while notifications keep arriving', async () => {
    (globalThis as { FileSystemObserver?: unknown }).FileSystemObserver = FakeObserver;
    const { watcher, scanner } = fixtureCreate(() => true);
    await startWatcher(watcher);
    const first = scanner.scans;
    for (let tick = 0; tick < 300; tick++) {
      FakeObserver.last?.fire('pics/set0/p0.png');
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(scanner.peak).toBe(1);
    expect(scanner.scans - first).toBeLessThan(10);
    watcher.stop();
  });

  it('does not storm when notifications arrive but nothing changed', async () => {
    (globalThis as { FileSystemObserver?: unknown }).FileSystemObserver = FakeObserver;
    const { watcher, scanner } = fixtureCreate(() => true);
    await startWatcher(watcher);
    const first = scanner.scans;
    for (let tick = 0; tick < 600; tick++) {
      FakeObserver.last?.fire('pics/set1/p1.png');
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(scanner.scans - first).toBeLessThanOrEqual(7);
    watcher.stop();
  });

  it('shows a real change right after a quiet stretch of notifications', async () => {
    (globalThis as { FileSystemObserver?: unknown }).FileSystemObserver = FakeObserver;
    const { root, watcher, diffs } = fixtureCreate(() => true);
    await startWatcher(watcher);
    for (let tick = 0; tick < 300; tick++) {
      FakeObserver.last?.fire('pics/set1/p1.png');
      await vi.advanceTimersByTimeAsync(100);
    }
    const before = diffs.length;
    root.put('pics/new.png', 'n');
    FakeObserver.last?.fire('pics/new.png');
    await vi.advanceTimersByTimeAsync(PROJECT_WATCHER_QUIET_MAXIMUM_MS + 500);
    expect(diffs.length).toBe(before + 1);
    expect(diffs[before]?.added.map((file) => file.path)).toEqual(['pics/new.png']);
    watcher.stop();
  });

  it('stretches focused polls while nothing changes and polls steadily when unfocused', async () => {
    const focused = fixtureCreate(() => true);
    const blurred = fixtureCreate(() => false);
    await startWatcher(focused.watcher);
    await startWatcher(blurred.watcher);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(blurred.scanner.scans).toBeGreaterThanOrEqual(15);
    expect(focused.scanner.scans).toBeLessThanOrEqual(8);
    expect(focused.scanner.scans).toBeGreaterThanOrEqual(4);
    focused.watcher.stop();
    blurred.watcher.stop();
  });

  it('reads far fewer file stats per minute than before when idle and focused', async () => {
    const { watcher, scanner } = fixtureCreate(() => true);
    await startWatcher(watcher);
    const perScan = scanner.statReads;
    await vi.advanceTimersByTimeAsync(60_000);
    const perMinuteBefore = Math.floor(60_000 / (PROJECT_WATCHER_POLL_VISIBLE_MS + 5 * 2 * FOLDER_LIST_MS)) * perScan;
    expect(scanner.statReads).toBeLessThan(perMinuteBefore / 3);
    watcher.stop();
  });

  it('rescans at once when the window gets the focus back and sees every kind of change', async () => {
    let focused = false;
    const { root, watcher, diffs } = fixtureCreate(() => focused);
    await startWatcher(watcher);
    await vi.advanceTimersByTimeAsync(120_000);
    focused = true;
    root.put('pics/set0/added.png', 'a');
    root.put('pics/set1/p1.png', 'changed contents');
    root.delete('pics/set2/p2.png');
    root.move('pics/set3/p3.png', 'pics/set3/renamed/p3.png');
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(1500);
    const diff = diffs.at(-1);
    expect(diff?.added.map((file) => file.path)).toContain('pics/set0/added.png');
    expect(diff?.changed.map((file) => file.path)).toContain('pics/set1/p1.png');
    expect(diff?.removed.map((file) => file.path)).toContain('pics/set2/p2.png');
    expect(diff?.renamed.map((rename) => rename.to.path)).toContain('pics/set3/renamed/p3.png');
    watcher.stop();
  });

  it('returns to short polls after a change and after a manual rescan', async () => {
    const { root, watcher, scanner } = fixtureCreate(() => true);
    await startWatcher(watcher);
    await vi.advanceTimersByTimeAsync(60_000);
    root.put('pics/late.png', 'l');
    await vi.advanceTimersByTimeAsync(PROJECT_WATCHER_QUIET_MAXIMUM_MS + 500);
    expect(watcher.snapshot().files.has('pics/late.png')).toBe(true);
    const manual = watcher.rescan();
    await vi.advanceTimersByTimeAsync(2000);
    await manual;
    const afterManual = scanner.scans;
    await vi.advanceTimersByTimeAsync(12_000);
    expect(scanner.scans - afterManual).toBeGreaterThanOrEqual(2);
    watcher.stop();
  });

  it('stops all scheduling and focus listening when stopped', async () => {
    const { watcher, scanner } = fixtureCreate(() => true);
    await startWatcher(watcher);
    watcher.stop();
    const stopped = scanner.scans;
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(scanner.scans).toBe(stopped);
  });

  it('keeps the explicit rescan prompt even after a long quiet stretch', async () => {
    const { root, watcher } = fixtureCreate(() => true);
    await startWatcher(watcher);
    await vi.advanceTimersByTimeAsync(60_000);
    root.put('pics/saved.png', 's');
    const pending = watcher.rescan();
    await vi.advanceTimersByTimeAsync(1000);
    await pending;
    expect(watcher.snapshot().files.has('pics/saved.png')).toBe(true);
    watcher.stop();
  });
});
