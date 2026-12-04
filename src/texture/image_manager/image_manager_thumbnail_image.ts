import { imageManagerRgbaBytes, type ImageManagerThumbnail } from './image_manager_types.js';

/**
 * CreateImageBitmap options so a thumbnail uploads like the full image (an
 * HTMLImageElement on a THREE.Texture with flipY and premultiplyAlpha left at
 * their defaults). Three.js ignores texture.flipY, texture.premultiplyAlpha and
 * UNPACK_COLORSPACE_CONVERSION for ImageBitmap; they have to be applied here.
 * The viewport shader samples only .rgb (alpha is ignored at both the thumbnail
 * and the full stage), so straight, unflipped hidden RGB under alpha=0 must be
 * preserved or it shows as a glitched matte.
 */
export const IMAGE_MANAGER_THUMBNAIL_SURFACE_BITMAP_OPTIONS: ImageBitmapOptions = {
  imageOrientation: 'flipY',
  premultiplyAlpha: 'none',
  colorSpaceConversion: 'none',
};

/** Decodes of a thumbnail that have not settled yet, so two callers share one. */
const imageManagerThumbnailImagePending = new WeakMap<ImageManagerThumbnail, Promise<ImageManagerThumbnail['image']>>();

/** Images already prepared for a 3D surface (do not flip or convert again). */
const imageManagerThumbnailSurfaceReady = new WeakSet<object>();

/**
 * Returns the memory a thumbnail holds: its file and its decoded pixels, which
 * are many times larger.
 *
 * @param thumbnail Thumbnail.
 * @returns Bytes.
 */
export function imageManagerThumbnailBytes(thumbnail: ImageManagerThumbnail): number {
  const pixels = thumbnail.image === undefined ? 0 : imageManagerRgbaBytes(thumbnail.width, thumbnail.height);
  return thumbnail.blob.size + pixels;
}

/**
 * Returns a thumbnail's decoded image when it is already in memory.
 *
 * @param thumbnail Thumbnail.
 * @returns Decoded image, or undefined when it has not been decoded yet.
 */
export function imageManagerThumbnailImageOf(
  thumbnail: ImageManagerThumbnail,
): ImageManagerThumbnail['image'] | undefined {
  return thumbnail.image;
}

/**
 * Ensures a thumbnail has a 3D-ready image: an HTMLImageElement (the same kind
 * as the full image, so texture.flipY applies) or an ImageBitmap created with
 * {@link IMAGE_MANAGER_THUMBNAIL_SURFACE_BITMAP_OPTIONS}. A raw bitmap left by
 * the thumbnail worker is converted once.
 *
 * @param thumbnail Thumbnail.
 * @returns The surface image, or undefined when it could not be made.
 */
export function imageManagerThumbnailImageEnsure(
  thumbnail: ImageManagerThumbnail,
): Promise<ImageManagerThumbnail['image'] | undefined> {
  if (thumbnail.image !== undefined && imageManagerThumbnailSurfaceReady.has(thumbnail.image)) {
    return Promise.resolve(thumbnail.image);
  }
  const pending = imageManagerThumbnailImagePending.get(thumbnail);
  if (pending !== undefined) return pending;
  const work = imageManagerThumbnailSurfaceImage(thumbnail.image ?? thumbnail.blob).then((image) => {
    const previous = thumbnail.image;
    if (image !== null) {
      thumbnail.image = image;
      imageManagerThumbnailSurfaceReady.add(image);
    }
    imageManagerThumbnailImagePending.delete(thumbnail);
    if (previous !== undefined && previous !== image) imageManagerThumbnailImageClose(previous);
    return thumbnail.image;
  });
  imageManagerThumbnailImagePending.set(thumbnail, work);
  return work;
}

/**
 * Lets go of a thumbnail's decoded image (ImageBitmap.close when it is one).
 * Safe to call when other entries may still share the same thumbnail: only the
 * last holder should call this.
 *
 * @param thumbnail Thumbnail.
 */
export function imageManagerThumbnailImageFree(thumbnail: ImageManagerThumbnail): void {
  const image = thumbnail.image;
  delete thumbnail.image;
  if (image !== undefined) imageManagerThumbnailImageClose(image);
}

/**
 * Makes a 3D-ready image from a thumbnail file or a raw (unflipped) bitmap. An
 * HTMLImageElement is returned as-is: texture.flipY already orients it.
 *
 * @param source File, worker bitmap or image element.
 * @returns Surface image, or null.
 */
export async function imageManagerThumbnailSurfaceImage(
  source: ImageBitmap | Blob | HTMLImageElement,
): Promise<ImageBitmap | HTMLImageElement | null> {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) return source;
  if (typeof createImageBitmap !== 'function') return null;
  try {
    return await createImageBitmap(source, IMAGE_MANAGER_THUMBNAIL_SURFACE_BITMAP_OPTIONS);
  } catch {
    return null;
  }
}

/**
 * Closes an ImageBitmap; ignores images that cannot be closed.
 *
 * @param image Image.
 */
function imageManagerThumbnailImageClose(image: ImageBitmap | HTMLImageElement): void {
  if (typeof (image as ImageBitmap).close === 'function') {
    try {
      (image as ImageBitmap).close();
    } catch {
      // Already closed.
    }
  }
}
