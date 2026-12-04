import { beforeAll, describe, expect, it } from 'vitest';
import { ManagerImage } from '@/texture/image_manager/manager_image.js';
import type { ImageManagerFullImage, ImageManagerThumbnail } from '@/texture/image_manager/image_manager_types.js';

/** Side of the test thumbnails. */
const SIDE = 16;

/**
 * Makes a thumbnail with decoded pixels.
 *
 * @param closed Called when the pixels are freed.
 * @returns Thumbnail.
 */
function thumbnailCreate(closed: () => void): ImageManagerThumbnail {
  const image = { width: SIDE, height: SIDE, close: closed } as unknown as ImageBitmap;
  return { blob: new Blob(['x']), width: SIDE, height: SIDE, sourceWidth: SIDE, sourceHeight: SIDE, image };
}

beforeAll(() => {
  let next = 0;
  if (typeof URL.createObjectURL !== 'function')
    Object.assign(URL, { createObjectURL: () => `blob:disk/${next++}`, revokeObjectURL: () => undefined });
});

describe('ManagerImage files that stay on disk', () => {
  it('reads the file for a thumbnail and for the full image', async () => {
    const file = new Blob(['image bytes']);
    const used: Blob[] = [];
    const manager = new ManagerImage({
      fullLoad: (source, done) => {
        used.push(source.blob);
        done({ width: SIDE, height: SIDE, close: () => undefined } as unknown as ImageManagerFullImage);
      },
      thumbnailMake: async (blob) => {
        used.push(blob);
        return thumbnailCreate(() => undefined);
      },
    });
    manager.sourceSet({ name: 'a', origin: 'project', blob: new Blob([]), url: 'a', read: async () => file });
    expect(await manager.acquireThumbnail('a')!.ready).not.toBeNull();
    expect(await manager.acquireFull('a')!.ready).not.toBeNull();
    expect(used).toEqual([file, file]);
  });

  it('frees decoded thumbnail pixels once nobody shows them, and keeps the small file', async () => {
    let freed = 0;
    const manager = new ManagerImage({ thumbnailMake: async () => thumbnailCreate(() => (freed += 1)) });
    manager.sourceSet({ name: 'a', origin: 'project', blob: new Blob(['x']), url: 'a' });
    const first = manager.acquireThumbnail('a')!;
    const second = manager.acquireThumbnail('a')!;
    await first.ready;
    expect(manager.ledger().thumbnailBytes).toBeGreaterThan(SIDE * SIDE * 4);
    const freedBefore = freed;
    first.release();
    expect(freed).toBe(freedBefore);
    second.release();
    expect(freed).toBe(freedBefore + 1);
    expect(manager.ledger().thumbnailBytes).toBeLessThan(SIDE * SIDE * 4);
    expect(manager.acquireThumbnail('a')!.value?.blob.size).toBeGreaterThan(0);
  });
});
