import type { ImageManagerThumbnail } from './image_manager_types.js';

/** Decodes of a thumbnail that have not settled yet, so two callers share one. */
const imageManagerThumbnailImagePending = new WeakMap<ImageManagerThumbnail, Promise<ImageManagerThumbnail['image']>>();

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
 * Decodes a thumbnail's file if it has no image yet, and stores it on the
 * thumbnail so the next look-up is synchronous. Callers that already have
 * pixels (the thumbnail worker kept them) skip the decode.
 *
 * @param thumbnail Thumbnail.
 * @returns The decoded image, or undefined when it could not be decoded.
 */
export function imageManagerThumbnailImageEnsure(
  thumbnail: ImageManagerThumbnail,
): Promise<ImageManagerThumbnail['image'] | undefined> {
  if (thumbnail.image !== undefined) return Promise.resolve(thumbnail.image);
  const pending = imageManagerThumbnailImagePending.get(thumbnail);
  if (pending !== undefined) return pending;
  const work = imageManagerThumbnailImageDecode(thumbnail.blob).then((image) => {
    if (image !== null) thumbnail.image = image;
    imageManagerThumbnailImagePending.delete(thumbnail);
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
  if (image !== undefined && typeof (image as ImageBitmap).close === 'function') {
    try {
      (image as ImageBitmap).close();
    } catch {
      // Already closed.
    }
  }
}

/**
 * Decodes a thumbnail file.
 *
 * @param blob Encoded thumbnail.
 * @returns Decoded image, or null.
 */
async function imageManagerThumbnailImageDecode(blob: Blob): Promise<ImageBitmap | HTMLImageElement | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    return await createImageBitmap(blob);
  } catch {
    return null;
  }
}
