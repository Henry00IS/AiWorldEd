/** Side of a texture thumbnail on a bench tile, in pixels. */
export const VR_WORKBENCH_THUMBNAIL_PIXELS = 96;

/** Thumbnails kept before the oldest are dropped. */
const VR_WORKBENCH_THUMBNAIL_LIMIT = 512;

/**
 * Small decoded pictures of texture files for the bench's texture tiles. Each
 * file is fetched and shrunk once, off the main thread (createImageBitmap), so
 * painting a tile never scales a full-size texture.
 */
export class VrWorkbenchThumbnails {
  private readonly bitmaps = new Map<string, ImageBitmap | null>();

  /**
   * Returns a file's thumbnail, starting its load on the first ask.
   *
   * @param url File URL (an object URL of the texture file).
   * @returns Thumbnail, or null while loading or when it failed.
   */
  get(url: string): ImageBitmap | null {
    if (!this.bitmaps.has(url)) this.load(url);
    return this.bitmaps.get(url) ?? null;
  }

  /**
   * Fetches and shrinks one file.
   *
   * @param url File URL.
   */
  private load(url: string): void {
    if (this.bitmaps.size >= VR_WORKBENCH_THUMBNAIL_LIMIT) this.clear();
    this.bitmaps.set(url, null);
    if (typeof createImageBitmap !== 'function' || typeof fetch !== 'function') return;
    const side = VR_WORKBENCH_THUMBNAIL_PIXELS;
    fetch(url)
      .then((response) => response.blob())
      .then((blob) => createImageBitmap(blob, { resizeWidth: side, resizeHeight: side, resizeQuality: 'medium' }))
      .then((bitmap) => this.loaded(url, bitmap))
      .catch(() => undefined);
  }

  /**
   * Stores a loaded thumbnail unless it was dropped meanwhile.
   *
   * @param url File URL.
   * @param bitmap Thumbnail.
   */
  private loaded(url: string, bitmap: ImageBitmap): void {
    if (this.bitmaps.has(url)) this.bitmaps.set(url, bitmap);
    else bitmap.close();
  }

  /** Frees every thumbnail. */
  clear(): void {
    this.bitmaps.forEach((bitmap) => bitmap?.close());
    this.bitmaps.clear();
  }
}

/** The bench's thumbnails. */
export const vrWorkbenchThumbnails = new VrWorkbenchThumbnails();
