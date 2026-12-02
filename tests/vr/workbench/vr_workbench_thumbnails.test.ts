import { afterEach, describe, expect, it, vi } from 'vitest';
import { VR_WORKBENCH_THUMBNAIL_PIXELS, VrWorkbenchThumbnails } from '@/vr/workbench/vr_workbench_thumbnails.js';

describe('VrWorkbenchThumbnails', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads a shrunken thumbnail once and frees it on clear', async () => {
    const close = vi.fn();
    const bitmap = { close } as unknown as ImageBitmap;
    const fetchMock = vi.fn(() => Promise.resolve({ blob: () => Promise.resolve(new Blob()) }));
    const createMock = vi.fn(() => Promise.resolve(bitmap));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('createImageBitmap', createMock);
    const thumbnails = new VrWorkbenchThumbnails();
    expect(thumbnails.get('blob:brick')).toBeNull();
    await vi.waitFor(() => expect(thumbnails.get('blob:brick')).toBe(bitmap));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(createMock).toHaveBeenCalledWith(
      expect.any(Blob),
      expect.objectContaining({ resizeWidth: VR_WORKBENCH_THUMBNAIL_PIXELS }),
    );
    thumbnails.clear();
    expect(close).toHaveBeenCalledOnce();
  });

  it('stays empty where images cannot be decoded', () => {
    vi.stubGlobal('createImageBitmap', undefined);
    expect(new VrWorkbenchThumbnails().get('blob:x')).toBeNull();
  });
});
