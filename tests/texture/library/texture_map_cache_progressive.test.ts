import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { TextureMapCache } from '@/texture/library/texture_map_cache.js';
import { TextureMapPreviews } from '@/texture/library/texture_map_preview.js';
import { TextureLibrary } from '@/texture/library/texture_library.js';
import {
  createTextureBrowserEntry,
  createTextureBrowserRemoteEntry,
  type TextureBrowserEntry,
} from '@/texture/library/texture_browser_entry.js';
import { ManagerImage, IMAGE_MANAGER_GPU_UNUSED_MS } from '@/texture/image_manager/manager_image.js';
import { setImageManagerForTests } from '@/texture/image_manager/image_manager_shared.js';
import type {
  ImageManagerFullImage,
  ImageManagerRemote,
  ImageManagerThumbnail,
} from '@/texture/image_manager/image_manager_types.js';
import { mockObjectUrlApis } from './utils_object_url_test.js';
import { getLoadingCheckerImage, getMissingCheckerImage } from '@/texture/library/factory_missing_texture.js';

// jsdom has no canvas 2D, where the pink checker falls back to the plain one: tell them apart here.
vi.mock('@/texture/library/factory_missing_texture.js', () => {
  const pink = { missingTexture: true };
  const orange = { loadingTexture: true };
  return {
    getMissingCheckerImage: () => pink,
    getLoadingCheckerImage: () => orange,
    isMissingCheckerImage: (image: unknown) => image === pink,
  };
});

/** Thumbnail of a 2048 × 1024 image (aspect kept, long side 256). */
const THUMBNAIL: ImageManagerThumbnail = {
  blob: new Blob([new Uint8Array(32)], { type: 'image/webp' }),
  width: 256,
  height: 128,
  sourceWidth: 2048,
  sourceHeight: 1024,
};

/**
 * A manager whose full images load when the test says, and whose thumbnails are
 * made at once.
 *
 * @returns Manager and its controls.
 */
function managerCreate() {
  let clock = 0;
  const sweeps: (() => void)[] = [];
  const fullPending: ((image: ImageManagerFullImage | null) => void)[] = [];
  const thumbnailsMade: Blob[] = [];
  const manager = new ManagerImage({
    now: () => clock,
    schedule: (callback) => sweeps.push(callback),
    fullLoad: (_source, done) => fullPending.push(done),
    thumbnailMake: (blob) => {
      thumbnailsMade.push(blob);
      return Promise.resolve({ ...THUMBNAIL });
    },
  });
  return {
    manager,
    fullPending,
    thumbnailsMade,
    tick: (ms: number) => (clock += ms),
    sweep: () => sweeps.splice(0).forEach((callback) => callback()),
  };
}

/** Image elements the fake decoder made from thumbnails. */
const decodedThumbnails: HTMLImageElement[] = [];

/**
 * Decodes a thumbnail into a stand-in image of its size, at once.
 *
 * @returns Previews using the fake decoder.
 */
function previewsCreate(): TextureMapPreviews {
  return new TextureMapPreviews((blob, done) => {
    const image = { width: 256, height: 128, blob } as unknown as HTMLImageElement;
    decodedThumbnails.push(image);
    done(image);
  });
}

/**
 * Builds a cache over one library entry.
 *
 * @param entry Entry.
 * @returns Cache.
 */
function cacheCreate(entry: TextureBrowserEntry): TextureMapCache {
  const library = new TextureLibrary();
  library.replaceAll('root', [entry]);
  const cache = new TextureMapCache(previewsCreate());
  cache.setLibrary(library);
  return cache;
}

/** Lets promise callbacks run. */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('TextureMapCache progressive textures', () => {
  let fixture: ReturnType<typeof managerCreate>;

  beforeEach(() => {
    mockObjectUrlApis('blob:progressive');
    fixture = managerCreate();
    setImageManagerForTests(fixture.manager);
    decodedThumbnails.length = 0;
  });
  afterEach(() => {
    setImageManagerForTests(null);
    vi.restoreAllMocks();
  });

  it('stand-alone: shows a local thumbnail while the full image decodes, then swaps on the same texture', async () => {
    const entry = createTextureBrowserEntry(new File(['x'], 'wide.png', { type: 'image/png' }), 'wide.png');
    // The texture browser made its thumbnail already.
    const browser = fixture.manager.acquireThumbnail(entry.previewObjectUrl)!;
    await flush();
    const cache = cacheCreate(entry);
    const texture = cache.resolve('wide.png');
    await flush();
    const wrap = [texture.wrapS, texture.wrapT, texture.minFilter, texture.magFilter, texture.generateMipmaps];
    expect(texture.image).toBe(decodedThumbnails[0]);
    expect((texture.image as { width: number; height: number }).width / 2).toBe(
      (texture.image as { height: number }).height,
    );
    const full = { width: 2048, height: 1024, close: () => {} } as unknown as ImageManagerFullImage;
    const version = texture.version;
    fixture.fullPending[0]!(full);
    expect(cache.resolve('wide.png')).toBe(texture);
    expect(texture.image).toBe(full);
    expect(texture.version).toBeGreaterThan(version);
    expect([texture.wrapS, texture.wrapT, texture.minFilter, texture.magFilter, texture.generateMipmaps]).toEqual(wrap);
    // The preview let go of the thumbnail; only the browser holds it.
    expect(fixture.manager.entriesInfo()[0]!.levels.thumbnail.users).toBe(1);
    browser.release();
  });

  it('shows a resident thumbnail on the first frame, never an orange checker', async () => {
    const image = { width: 256, height: 128, resident: true } as unknown as HTMLImageElement;
    const thumbnail: ImageManagerThumbnail = { ...THUMBNAIL, image };
    const manager = new ManagerImage({
      now: () => 0,
      fullLoad: () => undefined,
      thumbnailMake: () => Promise.resolve(thumbnail),
    });
    setImageManagerForTests(manager);
    const entry = createTextureBrowserEntry(new File(['x'], 'wide.png', { type: 'image/png' }), 'wide.png');
    const browser = manager.acquireThumbnail(entry.previewObjectUrl)!;
    await flush();
    expect(browser.value?.image).toBe(image);
    let decoded = 0;
    const library = new TextureLibrary();
    library.replaceAll('root', [entry]);
    const cache = new TextureMapCache(
      new TextureMapPreviews((_blob, done) => {
        decoded += 1;
        setTimeout(() => done({ width: 1, height: 1 } as HTMLImageElement), 1000);
      }),
    );
    cache.setLibrary(library);
    const texture = cache.resolve('wide.png');
    expect(texture.image).toBe(image);
    expect(texture.image).not.toBe(getLoadingCheckerImage());
    expect(decoded).toBe(0);
    browser.release();
  });

  it('collaboration: a resident remote thumbnail is on the first frame too', async () => {
    const image = { width: 256, height: 128, remote: true } as unknown as HTMLImageElement;
    const remote: ImageManagerRemote = {
      thumbnail: () => Promise.resolve({ ...THUMBNAIL, image }),
      full: () => new Promise(() => undefined),
      fetchedBytes: () => 0,
    };
    const entry = createTextureBrowserRemoteEntry('room/wide.png', 'wide.png', 1000, remote);
    const browser = fixture.manager.acquireThumbnail(entry.previewObjectUrl)!;
    await flush();
    let decoded = 0;
    const cache = new TextureMapCache(
      new TextureMapPreviews((_blob, done) => {
        decoded += 1;
        setTimeout(() => done({ width: 1, height: 1 } as HTMLImageElement), 1000);
      }),
    );
    const library = new TextureLibrary();
    library.replaceAll('root', [entry]);
    cache.setLibrary(library);
    const texture = cache.resolve('room/wide.png');
    expect(texture.image).toBe(image);
    expect(texture.image).not.toBe(getLoadingCheckerImage());
    expect(decoded).toBe(0);
    browser.release();
  });

  it('stand-alone: does not decode a file a second time just to make a preview', async () => {
    const entry = createTextureBrowserEntry(new File(['x'], 'stone.png', { type: 'image/png' }), 'stone.png');
    const cache = cacheCreate(entry);
    const texture = cache.resolve('stone.png');
    await flush();
    expect(fixture.thumbnailsMade).toEqual([]);
    expect(decodedThumbnails).toEqual([]);
    const full = { width: 64, height: 64, close: () => {} } as unknown as ImageManagerFullImage;
    fixture.fullPending[0]!(full);
    expect(texture.image).toBe(full);
  });

  it('collaboration: the same path shows the fetched thumbnail, then the fetched full image', async () => {
    const fulls: ((blob: Blob | null) => void)[] = [];
    const remote: ImageManagerRemote = {
      thumbnail: () => Promise.resolve({ ...THUMBNAIL }),
      full: () => new Promise((resolve) => fulls.push(resolve)),
      fetchedBytes: () => 0,
    };
    const entry = createTextureBrowserRemoteEntry('room/wide.png', 'wide.png', 1000, remote);
    const cache = cacheCreate(entry);
    const texture = cache.resolve('room/wide.png');
    await flush();
    expect(texture.image).toBe(decodedThumbnails[0]);
    expect(texture.flipY).toBe(true);
    expect(texture.premultiplyAlpha).toBe(false);
    fulls[0]!(new Blob([new Uint8Array(8)], { type: 'image/png' }));
    await flush();
    const full = { width: 2048, height: 1024, close: () => {} } as unknown as ImageManagerFullImage;
    fixture.fullPending[0]!(full);
    expect(texture.image).toBe(full);
    expect(texture.flipY).toBe(true);
    expect(texture.premultiplyAlpha).toBe(false);

    // Unused for a while: the full image is let go of (thumbnail shown) and fetched again when bound.
    const material = new THREE.MeshBasicMaterial({ map: texture });
    cache.materialBind(material, texture);
    material.dispose();
    fixture.tick(IMAGE_MANAGER_GPU_UNUSED_MS);
    fixture.sweep();
    await flush();
    expect(texture.image).toBe(decodedThumbnails.at(-1));
    expect((texture.image as { width: number }).width).toBe(256);
    expect(fixture.manager.entriesInfo()[0]!.levels.full.users).toBe(0);
    const again = new THREE.MeshBasicMaterial({ map: texture });
    cache.materialBind(again, texture);
    expect(fixture.manager.entriesInfo()[0]!.levels.full.users).toBe(1);
  });

  it('shows the orange checker while loading and the pink one only when the image cannot be had', async () => {
    const fulls: ((blob: Blob | null) => void)[] = [];
    const remote: ImageManagerRemote = {
      thumbnail: () => new Promise(() => undefined),
      full: () => new Promise((resolve) => fulls.push(resolve)),
      fetchedBytes: () => 0,
    };
    const cache = cacheCreate(createTextureBrowserRemoteEntry('gone.png', 'gone.png', 10, remote));
    const texture = cache.resolve('gone.png');
    expect(texture.image).toBe(getLoadingCheckerImage());
    fulls[0]!(null);
    await flush();
    expect(texture.image).toBe(getMissingCheckerImage());
  });
});
