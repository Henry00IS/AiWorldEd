import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  IMAGE_MANAGER_THUMBNAIL_SURFACE_BITMAP_OPTIONS,
  imageManagerThumbnailImageEnsure,
} from '@/texture/image_manager/image_manager_thumbnail_image.js';
import type { ImageManagerThumbnail } from '@/texture/image_manager/image_manager_types.js';

/** A stand-in ImageBitmap. */
class FakeImageBitmap {
  readonly label: string;
  closed = false;
  constructor(label: string) {
    this.label = label;
  }
  close(): void {
    this.closed = true;
  }
}

/** Builds a thumbnail, optionally with a raw worker bitmap already attached. */
function thumbnail(image?: ImageManagerThumbnail['image']): ImageManagerThumbnail {
  return {
    blob: new Blob([new Uint8Array(4)], { type: 'image/webp' }),
    width: 4,
    height: 2,
    sourceWidth: 8,
    sourceHeight: 4,
    ...(image === undefined ? {} : { image }),
  };
}

describe('imageManagerThumbnailImageEnsure', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('creates a surface ImageBitmap flipped, with straight alpha and no color conversion', async () => {
    const calls: { source: unknown; options: ImageBitmapOptions | undefined }[] = [];
    const made = new FakeImageBitmap('surface');
    vi.stubGlobal('ImageBitmap', FakeImageBitmap);
    vi.stubGlobal('createImageBitmap', async (source: unknown, options?: ImageBitmapOptions) => {
      calls.push({ source, options });
      return made;
    });
    const entry = thumbnail();
    expect(await imageManagerThumbnailImageEnsure(entry)).toBe(made);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.source).toBe(entry.blob);
    expect(calls[0]!.options).toEqual(IMAGE_MANAGER_THUMBNAIL_SURFACE_BITMAP_OPTIONS);
    expect(IMAGE_MANAGER_THUMBNAIL_SURFACE_BITMAP_OPTIONS).toEqual({
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
  });

  it('converts a raw worker ImageBitmap once, so a second ensure does not flip it again', async () => {
    const raw = new FakeImageBitmap('worker');
    const surface = new FakeImageBitmap('surface');
    const calls: unknown[] = [];
    vi.stubGlobal('ImageBitmap', FakeImageBitmap);
    vi.stubGlobal('createImageBitmap', async (source: unknown, options?: ImageBitmapOptions) => {
      calls.push({ source, options });
      return surface;
    });
    const entry = thumbnail(raw as unknown as ImageBitmap);
    expect(await imageManagerThumbnailImageEnsure(entry)).toBe(surface);
    expect(await imageManagerThumbnailImageEnsure(entry)).toBe(surface);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      source: raw,
      options: IMAGE_MANAGER_THUMBNAIL_SURFACE_BITMAP_OPTIONS,
    });
    expect(raw.closed).toBe(true);
    expect(entry.image).toBe(surface);
  });

  it('leaves an HTMLImageElement in place, matching the full-image path', async () => {
    const image = document.createElement('img');
    const create = vi.fn();
    vi.stubGlobal('createImageBitmap', create);
    const entry = thumbnail(image);
    expect(await imageManagerThumbnailImageEnsure(entry)).toBe(image);
    expect(create).not.toHaveBeenCalled();
    expect(entry.image).toBe(image);
  });
});
