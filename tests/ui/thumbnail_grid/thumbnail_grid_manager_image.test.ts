import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  THUMBNAIL_GRID_THUMB_CLASS,
  ThumbnailGrid,
  thumbnailGridCacheClear,
  thumbnailGridThumbCreate,
  thumbnailGridThumbSet,
  thumbnailGridTileRelease,
} from '@/ui/thumbnail_grid/thumbnail_grid.js';
import { ManagerImage } from '@/texture/image_manager/manager_image.js';
import { setImageManagerForTests } from '@/texture/image_manager/image_manager_shared.js';
import type { ImageManagerRemote, ImageManagerThumbnail } from '@/texture/image_manager/image_manager_types.js';

describe('thumbnail grid tiles on the image manager', () => {
  let manager: ManagerImage;
  const users = (url: string): number =>
    manager.entriesInfo().find((row) => row.key === url)?.levels.thumbnail.users ?? -1;

  beforeEach(() => {
    manager = new ManagerImage({ thumbnailMake: () => new Promise(() => {}), fullLoad: () => {} });
    setImageManagerForTests(manager);
    for (const url of ['blob:a', 'blob:b'])
      manager.sourceSet({ name: url, origin: 'test', blob: new Blob([url]), url });
  });
  afterEach(() => setImageManagerForTests(null));

  it('holds the thumbnail while the tile exists and lets go when it is dropped', () => {
    const thumb = thumbnailGridThumbCreate('', 'blob:a', 'cover');
    expect(users('blob:a')).toBe(1);
    thumbnailGridThumbSet(thumb, 'blob:a');
    expect(users('blob:a')).toBe(1);
    thumbnailGridThumbSet(thumb, 'blob:b');
    expect(users('blob:a')).toBe(0);
    expect(users('blob:b')).toBe(1);
    const tile = document.createElement('div');
    tile.appendChild(thumb);
    thumbnailGridTileRelease(tile);
    expect(users('blob:b')).toBe(0);
    expect(manager.liveHandles()).toBe(0);
  });

  it('takes no handle for images the manager does not know', () => {
    thumbnailGridThumbCreate('', 'data:image/png;base64,AAAA', 'contain');
    expect(manager.liveHandles()).toBe(0);
  });
});

/**
 * Builds a grid of a given inner width (8 px padding each side).
 *
 * @param width Client width in CSS pixels.
 * @returns Grid element.
 */
function gridCreate(width: number): HTMLElement {
  const grid = document.createElement('div');
  grid.style.padding = '8px';
  Object.defineProperty(grid, 'clientWidth', { configurable: true, get: () => width });
  document.body.appendChild(grid);
  return grid;
}

/** A remote thumbnail the test finishes when it wants. */
function thumbnailOf(bytes: number): ImageManagerThumbnail {
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: 'image/webp' }),
    width: 256,
    height: 128,
    sourceWidth: 512,
    sourceHeight: 256,
  };
}

describe('thumbnail grid after cache clear and recycle', () => {
  let manager: ManagerImage;
  const pending = new Map<string, (thumbnail: ImageManagerThumbnail | null) => void>();

  beforeEach(() => {
    pending.clear();
    manager = new ManagerImage({
      thumbnailMake: () => Promise.reject(new Error('room textures are fetched, not made')),
      fullLoad: () => undefined,
    });
    setImageManagerForTests(manager);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async (source: Blob) => ({
        width: 77,
        height: 39,
        close: vi.fn(),
        source,
      })),
    );
  });

  afterEach(() => {
    thumbnailGridCacheClear();
    setImageManagerForTests(null);
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /**
   * Registers a room texture whose thumbnail the test resolves later.
   *
   * @param url Object URL.
   */
  function remoteSource(url: string): void {
    const remote: ImageManagerRemote = {
      thumbnail: () => new Promise((resolve) => pending.set(url, resolve)),
      full: () => new Promise(() => undefined),
      fetchedBytes: () => 0,
    };
    manager.sourceSet({ name: url, origin: 'collaboration', blob: new File([], url), url, remote });
  }

  /** Finishes every in-flight thumbnail fetch. */
  async function settleAll(): Promise<void> {
    [...pending.entries()].forEach(([url, resolve], index) => {
      pending.delete(url);
      resolve(thumbnailOf(64 + index));
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  /**
   * Mounts tiles for the given URLs and lays the grid out (starts draws).
   *
   * @param grid Grid element.
   * @param thumbnails Layout.
   * @param urls Image URLs.
   * @returns Tile elements in the same order.
   */
  function show(grid: HTMLElement, thumbnails: ThumbnailGrid, urls: string[]): HTMLElement[] {
    hide([...grid.querySelectorAll<HTMLElement>(`.${THUMBNAIL_GRID_THUMB_CLASS}`)]);
    const tiles = urls.map((url) => {
      const thumb = thumbnailGridThumbCreate('', url, 'contain');
      grid.appendChild(thumb);
      return thumb;
    });
    thumbnails.layout();
    return tiles;
  }

  /**
   * Releases every tile (the browser closed, or those tiles scrolled out).
   *
   * @param tiles Tiles.
   */
  function hide(tiles: HTMLElement[]): void {
    tiles.forEach((tile) => {
      thumbnailGridTileRelease(tile);
      tile.remove();
    });
  }

  it('draws every visible tile after a cache clear and rapid recycle, once thumbnails are ready', async () => {
    const urls = Array.from({ length: 12 }, (_, index) => `blob:recycle-${index}`);
    urls.forEach(remoteSource);
    const grid = gridCreate(572);
    const thumbnails = new ThumbnailGrid(grid, { minColumnPx: 84, gapPx: 6, tileChromePx: 10 });

    // Open the browser, then close it before any thumbnail arrives.
    hide(show(grid, thumbnails, urls.slice(0, 4)));
    expect(manager.cacheClear()).toEqual({ ramBytes: 0, vramBytes: 0 });
    expect(pending.size).toBe(4);

    // Reopen, then scroll so fast that the first window is recycled before loads finish.
    show(grid, thumbnails, urls.slice(0, 4));
    show(grid, thumbnails, urls.slice(4, 8));
    const visible = show(grid, thumbnails, urls.slice(0, 4));

    await settleAll();
    thumbnails.layout();
    await vi.waitFor(() => {
      visible.forEach((tile) => expect(tile.querySelector('canvas'), tile.dataset['thumbnailUrl']).not.toBeNull());
    });
    // The manager kept (or finished) the thumbnails: a surface can still claim them.
    visible.forEach((tile) => {
      const handle = manager.acquireThumbnail(tile.dataset['thumbnailUrl']!)!;
      expect(handle.value).not.toBeNull();
      handle.release();
    });
    thumbnails.dispose();
  });
});
