import { ThemeCss } from '@/ui/theme/theme_ui_css_variables.js';
import type { ManagerImage } from '@/texture/image_manager/manager_image.js';
import type { ImageManagerEntryInfo, ImageManagerLevel } from '@/texture/image_manager/image_manager_types.js';
import { bytesFormatBinary } from '@/utils/utils_bytes_format.js';
import { debugMenuNote, debugMenuRow, debugMenuTable, type DebugMenuTab } from './debug_menu_tab.js';
import { DebugMenuScroll } from './debug_menu_scroll.js';
import { imageManagerThumbnailWorkerStatus } from '@/texture/image_manager/image_manager_thumbnail_maker.js';
import { projectDesktopFileTransportStatus } from '@/project/desktop/project_desktop_file_channel.js';

/** Rows shown at most (the most recently used). */
const DEBUG_MENU_IMAGES_MAX_ROWS = 400;

/** Column titles. */
const DEBUG_MENU_IMAGES_HEADERS = [
  'Path',
  'Source',
  'Where',
  'Fetched',
  'Key / hash',
  'Size',
  'Thumb',
  'Full',
  'GPU',
  'Bytes (est.)',
  'State',
  'Last used',
] as const;

/** Right-aligned columns. */
const DEBUG_MENU_IMAGES_NUMERIC = new Set([3, 5, 6, 7, 8, 9, 11]);

/** Debug Menu tab listing every image the image manager knows, live. */
export class DebugMenuImages implements DebugMenuTab {
  readonly label = 'Image handles';
  readonly element = document.createElement('div');
  private readonly summary = debugMenuNote('');
  private readonly background = debugMenuNote('');
  private readonly tableHost = document.createElement('div');
  private readonly scroll = new DebugMenuScroll(this.tableHost, 4);

  /**
   * Creates the tab.
   *
   * @param manager Image manager.
   * @param now Clock (for "last used").
   */
  constructor(
    private readonly manager: ManagerImage,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.element.style.display = 'flex';
    this.element.style.flexDirection = 'column';
    this.element.style.flex = '1';
    this.element.style.minHeight = '0';
    this.element.style.minWidth = '0';
    this.summary.style.padding = '8px 10px';
    this.background.style.padding = '0 10px 8px';
    this.background.style.borderBottom = `1px solid ${ThemeCss.separatorColor}`;
    this.tableHost.style.overflowX = 'auto';
    this.tableHost.style.padding = '0 4px 8px';
    this.element.append(this.summary, this.background, this.scroll.host);
  }

  /** Builds the list. */
  show(): void {
    this.scroll.bind();
    this.refresh();
  }

  /** Drops the list. */
  hide(): void {
    this.tableHost.replaceChildren();
    this.scroll.unbind();
  }

  /**
   * Status bar line: how many images the manager knows and their estimated
   * bytes over all levels.
   *
   * @returns Text.
   */
  status(): string {
    const rows = this.manager.entriesInfo();
    const bytes = rows.reduce(
      (sum, row) => sum + row.levels.thumbnail.bytes + row.levels.full.bytes + row.levels.gpu.bytes,
      0,
    );
    return `${rows.length} image${rows.length === 1 ? '' : 's'} · ${bytesFormatBinary(bytes)} (est.)`;
  }

  /** Rebuilds the list from the manager. */
  refresh(): void {
    const rows = this.manager.entriesInfo();
    const levels = (level: ImageManagerLevel): number => rows.filter((row) => row.levels[level].bytes > 0).length;
    this.summary.textContent =
      `${rows.length} images · ${this.manager.liveHandles()} live handles · ` +
      `${levels('thumbnail')} thumbnails, ${levels('full')} full images, ${levels('gpu')} on the GPU · ` +
      `${rows.filter((row) => row.pooled).length} in the unused pool · ` +
      `${bytesFormatBinary(rows.reduce((sum, row) => sum + row.fetchedBytes, 0))} fetched from the room owner. ` +
      'Thumb, Full and GPU count the users of each level; State is what the image holds in memory ' +
      '(hover a row for each level).';
    this.background.textContent = debugMenuImagesBackgroundText();
    const { table, body } = debugMenuTable(DEBUG_MENU_IMAGES_HEADERS, DEBUG_MENU_IMAGES_NUMERIC);
    const now = this.now();
    rows.slice(0, DEBUG_MENU_IMAGES_MAX_ROWS).forEach((row) => {
      const cells = debugMenuImagesCells(row, now);
      const element = debugMenuRow(body, cells, DEBUG_MENU_IMAGES_NUMERIC);
      element.title = `${row.path ?? row.name}\n${debugMenuImagesLevelStates(row)}\n${row.key}${row.hash === undefined ? '' : `\nsha256 ${row.hash}`}`;
      if (!row.sourced) element.style.opacity = '0.6';
    });
    if (rows.length === 0) this.tableHost.replaceChildren(debugMenuNote('The image manager holds no images yet.'));
    else if (rows.length > DEBUG_MENU_IMAGES_MAX_ROWS)
      this.tableHost.replaceChildren(table, debugMenuNote(`…and ${rows.length - DEBUG_MENU_IMAGES_MAX_ROWS} more`));
    else this.tableHost.replaceChildren(table);
    this.scroll.sync();
  }

  /** Nothing to stop. */
  dispose(): void {
    this.hide();
  }
}

/**
 * Tells where thumbnails are made and what desktop file reads go through, so a
 * silent fall back to the main thread shows.
 *
 * @returns Text.
 */
export function debugMenuImagesBackgroundText(): string {
  const worker = imageManagerThumbnailWorkerStatus();
  const workerText =
    worker.mode === 'idle'
      ? 'not started yet'
      : worker.mode === 'worker'
        ? `running (${worker.worker} made)`
        : `MAIN THREAD — ${worker.reason ?? 'unknown reason'} (${worker.mainThread} made there)`;
  const files = projectDesktopFileTransportStatus();
  const filesText =
    files.mode === 'idle'
      ? 'no desktop reads yet'
      : files.mode === 'channel'
        ? `loopback channel (${files.channelReads} reads, ${files.rpcReads} via RPC)`
        : `RPC FALLBACK — ${files.reason ?? 'unknown reason'} (${files.rpcReads} reads via RPC, ${files.channelReads} via the channel)`;
  return `Thumbnail worker: ${workerText}. Desktop file reads: ${filesText}.`;
}

/**
 * Builds the cells of one image row.
 *
 * @param row Image.
 * @param now Current time.
 * @returns Cell texts.
 */
export function debugMenuImagesCells(row: ImageManagerEntryInfo, now: number): string[] {
  const level = (name: ImageManagerLevel): string => String(row.levels[name].users);
  const bytes = row.levels.thumbnail.bytes + row.levels.full.bytes + row.levels.gpu.bytes;
  return [
    debugMenuImagesPathShort(row.path ?? row.name),
    row.origin,
    row.residence,
    row.residence === 'local' ? '' : bytesFormatBinary(row.fetchedBytes),
    row.hash === undefined ? debugMenuImagesKeyShort(row.key) : `#${row.hash.slice(0, 12)}`,
    row.width > 0 ? `${row.width}×${row.height}` : '?',
    level('thumbnail'),
    level('full'),
    level('gpu'),
    bytesFormatBinary(bytes),
    debugMenuImagesState(row),
    row.lastUsedMs > 0 ? debugMenuImagesAgo(now - row.lastUsedMs) : 'never',
  ];
}

/** Words for the state of a level. */
const DEBUG_MENU_IMAGES_STATE_WORDS = { empty: 'not loaded', loading: 'loading', ready: 'loaded', failed: 'failed' };

/** Names of the levels in the state column. */
const DEBUG_MENU_IMAGES_LEVEL_NAMES: Record<ImageManagerLevel, string> = {
  thumbnail: 'thumbnail',
  full: 'full',
  gpu: 'GPU',
};

/**
 * Describes each level's state in words (the row's tooltip).
 *
 * @param row Image.
 * @returns Text such as "thumbnail: loaded · full: loading · GPU: not loaded".
 */
export function debugMenuImagesLevelStates(row: ImageManagerEntryInfo): string {
  return (Object.keys(DEBUG_MENU_IMAGES_LEVEL_NAMES) as ImageManagerLevel[])
    .map((name) => `${DEBUG_MENU_IMAGES_LEVEL_NAMES[name]}: ${DEBUG_MENU_IMAGES_STATE_WORDS[row.levels[name].state]}`)
    .join(' · ');
}

/**
 * Sums up what an image holds in memory, from its levels: loading, full (a
 * decoded image or GPU upload), thumbnail only, missing (its file is gone),
 * failed or not loaded; held data nobody uses is marked as in the unused pool.
 *
 * @param row Image.
 * @returns State text.
 */
export function debugMenuImagesState(row: ImageManagerEntryInfo): string {
  const { thumbnail, full, gpu } = row.levels;
  const levels = [thumbnail, full, gpu];
  const pool = row.pooled ? ' (in unused pool)' : '';
  if (levels.some((level) => level.state === 'loading')) return 'loading';
  if (full.bytes > 0 || gpu.bytes > 0) return `full${pool}`;
  if (thumbnail.bytes > 0) return `thumbnail${pool}`;
  if (!row.sourced) return 'missing';
  if (levels.some((level) => level.state === 'failed')) return 'failed';
  return 'not loaded';
}

/** Longest path shown in the name column (longer ones keep their end). */
const DEBUG_MENU_IMAGES_PATH_MAX = 48;

/**
 * Shortens a path from the left, so its file name stays readable (the full path
 * is in the row's tooltip).
 *
 * @param path Path or name.
 * @returns Text such as "…/decals/dirt.png".
 */
export function debugMenuImagesPathShort(path: string): string {
  const chars = [...path];
  return chars.length <= DEBUG_MENU_IMAGES_PATH_MAX
    ? path
    : `…${chars.slice(chars.length - DEBUG_MENU_IMAGES_PATH_MAX + 1).join('')}`;
}

/**
 * Shortens an object URL to its last part.
 *
 * @param key Object URL.
 * @returns Short text.
 */
function debugMenuImagesKeyShort(key: string): string {
  const tail = key.slice(key.lastIndexOf('/') + 1);
  return tail.length > 13 ? `${tail.slice(0, 13)}…` : tail;
}

/**
 * Formats how long ago something happened.
 *
 * @param ms Milliseconds ago.
 * @returns Text such as "12 s ago".
 */
function debugMenuImagesAgo(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  return `${Math.round(seconds / 3600)} h ago`;
}
