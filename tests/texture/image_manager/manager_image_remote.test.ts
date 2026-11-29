import { beforeAll, describe, expect, it } from 'vitest';
import {
  IMAGE_MANAGER_GPU_UNUSED_MS,
  IMAGE_MANAGER_REMOTE_FULL_UNUSED_MS,
  ManagerImage,
} from '@/texture/image_manager/manager_image.js';
import type {
  ImageManagerFullImage,
  ImageManagerRemote,
  ImageManagerThumbnail,
} from '@/texture/image_manager/image_manager_types.js';

/** Full image stand-in. */
function bitmapFake(width: number, height: number): ImageManagerFullImage {
  return { width, height, close: () => {} } as unknown as ImageManagerFullImage;
}

/** A room texture whose fetches finish when the test says so. */
function remoteFixture() {
  let clock = 1000;
  const scheduled: (() => void)[] = [];
  const decoded: Blob[] = [];
  const manager = new ManagerImage({
    now: () => clock,
    schedule: (callback) => scheduled.push(callback),
    fullLoad: (source, done) => {
      decoded.push(source.blob);
      done(bitmapFake(512, 256));
    },
    thumbnailMake: () => Promise.reject(new Error('a room texture is never thumbnailed locally')),
  });
  const fulls: { signal: AbortSignal; resolve: (blob: Blob | null) => void }[] = [];
  const thumbnails: { signal: AbortSignal; resolve: (thumbnail: ImageManagerThumbnail | null) => void }[] = [];
  const remote: ImageManagerRemote = {
    full: (signal) => new Promise((resolve) => fulls.push({ signal, resolve })),
    thumbnail: (signal) => new Promise((resolve) => thumbnails.push({ signal, resolve })),
    fetchedBytes: () => 0,
  };
  manager.sourceSet({
    name: 'wall.png',
    origin: 'collaboration',
    blob: new File([], 'wall.png'),
    url: 'blob:wall',
    remote,
  });
  return {
    manager,
    fulls,
    thumbnails,
    decoded,
    scheduled,
    tick: (ms: number) => (clock += ms),
    sweep: () => scheduled.splice(0).forEach((callback) => callback()),
    flush: () => new Promise((resolve) => setTimeout(resolve, 0)),
  };
}

beforeAll(() => {
  let next = 0;
  if (typeof URL.createObjectURL !== 'function')
    Object.assign(URL, { createObjectURL: () => `blob:fetched/${next++}`, revokeObjectURL: () => undefined });
});

describe('ManagerImage room textures', () => {
  it('fetches the full file on first claim, decodes it and lets go of the file', async () => {
    const f = remoteFixture();
    const handle = f.manager.acquireFull('blob:wall')!;
    expect(f.fulls.length).toBe(1);
    expect(f.manager.entriesInfo()[0]!.residence).toBe('remote');
    const file = new Blob([new Uint8Array(10)], { type: 'image/png' });
    f.fulls[0]!.resolve(file);
    await f.flush();
    expect(handle.value).not.toBeNull();
    expect(f.decoded).toEqual([file]);
    expect(f.manager.entriesInfo()[0]!.residence).toBe('remote full');
  });

  it('drops an unused full image after a while and fetches it again when claimed', async () => {
    const f = remoteFixture();
    const handle = f.manager.acquireFull('blob:wall')!;
    f.fulls[0]!.resolve(new Blob([new Uint8Array(10)]));
    await f.flush();
    handle.release();
    f.tick(IMAGE_MANAGER_GPU_UNUSED_MS);
    f.sweep();
    expect(f.manager.entriesInfo()[0]!.levels.full.state).toBe('ready');
    f.tick(IMAGE_MANAGER_REMOTE_FULL_UNUSED_MS);
    f.sweep();
    expect(f.manager.entriesInfo()[0]!.levels.full.state).toBe('empty');
    const again = f.manager.acquireFull('blob:wall')!;
    expect(f.fulls.length).toBe(2);
    f.fulls[1]!.resolve(new Blob([new Uint8Array(10)]));
    await f.flush();
    expect(again.value).not.toBeNull();
  });

  it('keeps a full image a GPU upload may read again', async () => {
    const f = remoteFixture();
    const handle = f.manager.acquireFull('blob:wall')!;
    f.fulls[0]!.resolve(new Blob([new Uint8Array(10)]));
    await f.flush();
    const gpu = f.manager.acquireGpu('blob:wall', {}, { mipmaps: false, dispose: () => {} })!;
    handle.release();
    f.tick(IMAGE_MANAGER_REMOTE_FULL_UNUSED_MS * 2);
    f.sweep();
    expect(f.manager.entriesInfo()[0]!.levels.full.state).toBe('ready');
    gpu.release();
  });

  it('cancels a fetch nobody waits for any more and fetches again on the next claim', async () => {
    const f = remoteFixture();
    const handle = f.manager.acquireFull('blob:wall')!;
    const ready = handle.ready;
    handle.release();
    expect(f.fulls[0]!.signal.aborted).toBe(true);
    expect(await ready).toBeNull();
    f.fulls[0]!.resolve(new Blob([new Uint8Array(10)]));
    await f.flush();
    expect(f.decoded).toEqual([]);
    f.manager.acquireFull('blob:wall');
    expect(f.fulls.length).toBe(2);
  });

  it('fetches thumbnails instead of making them, and retries a failed one', async () => {
    const f = remoteFixture();
    expect(f.manager.thumbnailAvailable('blob:wall')).toBe(true);
    const handle = f.manager.acquireThumbnail('blob:wall')!;
    f.thumbnails[0]!.resolve(null);
    await f.flush();
    expect(handle.value).toBeNull();
    handle.release();
    const again = f.manager.acquireThumbnail('blob:wall')!;
    const thumbnail = {
      blob: new Blob([new Uint8Array(64)]),
      width: 256,
      height: 128,
      sourceWidth: 512,
      sourceHeight: 256,
    };
    f.thumbnails[1]!.resolve(thumbnail);
    await f.flush();
    expect(again.value).toBe(thumbnail);
    expect(f.manager.entriesInfo()[0]).toMatchObject({ residence: 'remote thumbnail', width: 512, height: 256 });
  });

  it('lets a thumbnail fetch finish after the last handle is released, and a new claim shares it', async () => {
    const f = remoteFixture();
    const first = f.manager.acquireThumbnail('blob:wall')!;
    const firstReady = first.ready;
    first.release();
    expect(f.thumbnails).toHaveLength(1);
    expect(f.thumbnails[0]!.signal.aborted).toBe(false);
    expect(f.manager.entriesInfo()[0]!.levels.thumbnail).toMatchObject({ users: 0, state: 'loading' });
    const again = f.manager.acquireThumbnail('blob:wall')!;
    expect(f.thumbnails).toHaveLength(1);
    const thumbnail = {
      blob: new Blob([new Uint8Array(64)]),
      width: 256,
      height: 128,
      sourceWidth: 512,
      sourceHeight: 256,
    };
    f.thumbnails[0]!.resolve(thumbnail);
    await f.flush();
    expect(await firstReady).toBe(thumbnail);
    expect(again.value).toBe(thumbnail);
  });

  it('leaves an unused in-flight thumbnail running through cacheClear, then notifies the next claim', async () => {
    const f = remoteFixture();
    const first = f.manager.acquireThumbnail('blob:wall')!;
    const firstReady = first.ready;
    first.release();
    expect(f.manager.cacheClear()).toEqual({ ramBytes: 0, vramBytes: 0 });
    expect(f.thumbnails[0]!.signal.aborted).toBe(false);
    expect(f.manager.entriesInfo()[0]!.levels.thumbnail.state).toBe('loading');
    const thumbnail = {
      blob: new Blob([new Uint8Array(64)]),
      width: 256,
      height: 128,
      sourceWidth: 512,
      sourceHeight: 256,
    };
    f.thumbnails[0]!.resolve(thumbnail);
    await f.flush();
    expect(await firstReady).toBe(thumbnail);
    expect(f.manager.acquireThumbnail('blob:wall')!.value).toBe(thumbnail);
    expect(f.thumbnails).toHaveLength(1);
  });

  it('treats a full fetch that fails like a file that does not load', async () => {
    const f = remoteFixture();
    const handle = f.manager.acquireFull('blob:wall')!;
    f.fulls[0]!.resolve(null);
    expect(await handle.ready).toBeNull();
    expect(f.manager.entriesInfo()[0]!.levels.full.state).toBe('failed');
  });
});
