import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  imageManagerThumbnailHasAlpha,
  imageManagerThumbnailPngEncode,
} from '@/texture/image_manager/image_manager_thumbnail_encode.js';

/**
 * Reads an unfiltered 8-bit RGBA PNG written by imageManagerThumbnailPngEncode.
 *
 * @param buffer PNG bytes.
 * @returns Size and pixels.
 */
function pngDecode(buffer: ArrayBuffer): { width: number; height: number; rgba: Uint8Array } {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50) throw new Error('not png');
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Uint8Array[] = [];
  while (offset < bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
    }
    if (type === 'IDAT') idat.push(data.slice());
    if (type === 'IEND') break;
    offset += 12 + length;
  }
  const raw = inflateSync(concat(idat));
  const stride = width * 4;
  const rgba = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    if (raw[y * (stride + 1)] !== 0) throw new Error('filtered');
    rgba.set(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), y * stride);
  }
  return { width, height, rgba };
}

/**
 * Concatenates chunks.
 *
 * @param chunks Pieces.
 * @returns One buffer.
 */
function concat(chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  chunks.forEach((chunk) => {
    out.set(chunk, offset);
    offset += chunk.length;
  });
  return out;
}

describe('imageManagerThumbnailPngEncode', () => {
  it('keeps RGB under alpha 0, so a 3D upload that ignores alpha matches the full image', async () => {
    const width = 2;
    const height = 2;
    const rgba = new Uint8Array([255, 255, 255, 0, 255, 230, 20, 80, 40, 200, 50, 255, 10, 20, 30, 0]);
    expect(imageManagerThumbnailHasAlpha(rgba)).toBe(true);
    expect(imageManagerThumbnailHasAlpha(new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]))).toBe(false);
    const blob = await imageManagerThumbnailPngEncode(width, height, rgba);
    expect(blob.type).toBe('image/png');
    const decoded = pngDecode(await blob.arrayBuffer());
    expect(decoded).toEqual({ width, height, rgba });
  });
});
