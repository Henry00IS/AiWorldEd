/**
 * Encodes a thumbnail so a 3D surface can upload it like the full image.
 *
 * Lossy WebP (and a 2D canvas round-trip) is fine for opaque images, but on
 * transparent ones the canvas premultiplies and toBlob/WebP invent RGB under
 * alpha=0 and at soft edges. The viewport shader samples only .rgb, so that
 * garbage shows as bright yellow/green speckles. This path reads straight RGBA
 * and, when any pixel is transparent, writes a PNG that keeps those hidden
 * colours.
 */

const IMAGE_MANAGER_THUMBNAIL_WEBP_QUALITY = 0.85;

const IMAGE_MANAGER_PNG_CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let crc = i;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    table[i] = crc >>> 0;
  }
  return table;
})();

/**
 * Encodes thumbnail pixels as a file the grid and a 3D surface can both use.
 *
 * @param bitmap Straight-alpha thumbnail pixels.
 * @returns Encoded image, or null.
 */
export async function imageManagerThumbnailEncode(bitmap: ImageBitmap): Promise<Blob | null> {
  const pixels = imageManagerThumbnailRgba(bitmap);
  if (pixels !== null && imageManagerThumbnailHasAlpha(pixels)) {
    try {
      return await imageManagerThumbnailPngEncode(bitmap.width, bitmap.height, pixels);
    } catch {
      // Fall through to the canvas path if deflate is missing.
    }
  }
  return imageManagerThumbnailCanvasEncode(bitmap);
}

/**
 * Writes a 8-bit RGBA PNG, keeping RGB of texels with alpha 0.
 *
 * @param width Width.
 * @param height Height.
 * @param rgba Tight RGBA rows, top first.
 * @returns PNG file.
 */
export async function imageManagerThumbnailPngEncode(width: number, height: number, rgba: Uint8Array): Promise<Blob> {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const compressed = await imageManagerThumbnailDeflate(raw);
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = new Uint8Array(8 + 12 + 13 + 12 + compressed.length + 12);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let offset = 8;
  offset = imageManagerThumbnailPngChunk(png, offset, 0x49484452, ihdr);
  offset = imageManagerThumbnailPngChunk(png, offset, 0x49444154, compressed);
  imageManagerThumbnailPngChunk(png, offset, 0x49454e44, new Uint8Array(0));
  return new Blob([png], { type: 'image/png' });
}

/**
 * Tells whether any texel is not fully opaque.
 *
 * @param rgba Tight RGBA.
 * @returns True when some alpha is below 255.
 */
export function imageManagerThumbnailHasAlpha(rgba: Uint8Array): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]! < 255) return true;
  return false;
}

/**
 * Reads straight RGBA from an ImageBitmap (top-left first). 2D canvas
 * getImageData is avoided: it premultiplies and zeros RGB under alpha 0.
 *
 * @param bitmap Pixels.
 * @returns RGBA, or null when WebGL is not available.
 */
export function imageManagerThumbnailRgba(bitmap: ImageBitmap): Uint8Array | null {
  const { width, height } = bitmap;
  const canvas: OffscreenCanvas | HTMLCanvasElement =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const options: WebGLContextAttributes = {
    alpha: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    antialias: false,
  };
  const gl = canvas.getContext('webgl2', options) ?? canvas.getContext('webgl', options);
  if (gl === null) return null;
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  if (texture === null || framebuffer === null) return null;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
  if ('UNPACK_COLORSPACE_CONVERSION_WEBGL' in gl)
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, (gl as WebGLRenderingContext).NONE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return null;
  const rgba = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(framebuffer);
  gl.deleteTexture(texture);
  return rgba;
}

/**
 * Encodes with a 2D canvas (WebP, or PNG where WebP is not supported). Used
 * only for fully opaque thumbnails, where a lossy file does not invent
 * colours.
 *
 * @param bitmap Pixels.
 * @returns Encoded image, or null.
 */
async function imageManagerThumbnailCanvasEncode(bitmap: ImageBitmap): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    const webp = await canvas.convertToBlob({ type: 'image/webp', quality: IMAGE_MANAGER_THUMBNAIL_WEBP_QUALITY });
    return webp.type === 'image/webp' ? webp : canvas.convertToBlob({ type: 'image/png' });
  }
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  if (context === null) return null;
  context.drawImage(bitmap, 0, 0);
  const encode = (type: string): Promise<Blob | null> =>
    new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, IMAGE_MANAGER_THUMBNAIL_WEBP_QUALITY));
  const webp = await encode('image/webp');
  return webp?.type === 'image/webp' ? webp : encode('image/png');
}

/**
 * Deflates bytes (PNG IDAT).
 *
 * @param raw Bytes.
 * @returns Deflate payload.
 */
async function imageManagerThumbnailDeflate(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') throw new Error('deflate');
  const payload = new ArrayBuffer(raw.byteLength);
  new Uint8Array(payload).set(raw);
  const stream = new CompressionStream('deflate');
  const reader = stream.readable.getReader();
  const writer = stream.writable.getWriter();
  // Read while writing: some runtimes deadlock if the readable is not consumed first.
  const reading = (async (): Promise<Uint8Array[]> => {
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return chunks;
      if (value !== undefined) chunks.push(value);
    }
  })();
  await writer.write(payload);
  await writer.close();
  const chunks = await reading;
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  chunks.forEach((chunk) => {
    out.set(chunk, offset);
    offset += chunk.length;
  });
  return out;
}

/**
 * Appends a PNG chunk at offset and returns the next offset.
 *
 * @param png File bytes.
 * @param offset Where the chunk starts.
 * @param type Four-byte type as a uint32.
 * @param data Chunk payload.
 * @returns Offset after the chunk.
 */
function imageManagerThumbnailPngChunk(png: Uint8Array, offset: number, type: number, data: Uint8Array): number {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  view.setUint32(offset, data.length);
  view.setUint32(offset + 4, type);
  png.set(data, offset + 8);
  const end = offset + 8 + data.length;
  view.setUint32(end, imageManagerThumbnailCrc32(png, offset + 4, end));
  return end + 4;
}

/**
 * CRC32 of a byte range (PNG: type and data).
 *
 * @param bytes Bytes.
 * @param start Inclusive start.
 * @param end Exclusive end.
 * @returns CRC.
 */
function imageManagerThumbnailCrc32(bytes: Uint8Array, start: number, end: number): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = IMAGE_MANAGER_PNG_CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
