import type * as THREE from 'three';
import { getImageManager } from '@/texture/image_manager/image_manager_shared.js';
import type { ImageManagerHandle } from '@/texture/image_manager/manager_image.js';
import type { ImageManagerThumbnail } from '@/texture/image_manager/image_manager_types.js';

/** Decodes a thumbnail file; calls done only when it loads. */
export type TextureMapPreviewDecode = (blob: Blob, done: (image: HTMLImageElement) => void) => void;

/** One texture showing a thumbnail while its full image loads. */
interface TextureMapPreview {
  url: string;
  handle: ImageManagerHandle<ImageManagerThumbnail>;
  image: ImageBitmap | HTMLImageElement | null;
}

/**
 * Shows thumbnails on surfaces while their full images load (decoded here or
 * fetched from a room owner). The thumbnail keeps the image's aspect ratio
 * (long side 256 px, never cropped), so with normalized UVs it maps exactly
 * like the full image: it goes into the same THREE.Texture (new image,
 * needsUpdate), so wrap, repeat, filters and mipmaps stay as they are and
 * materials never change, and the full image replaces it the same way.
 */
export class TextureMapPreviews {
  private readonly previews = new Map<string, TextureMapPreview>();

  /**
   * Creates the previews.
   *
   * @param decode Decodes a thumbnail file into an image (tests replace it).
   */
  constructor(private readonly decode: TextureMapPreviewDecode = textureMapPreviewDecode) {}

  /**
   * Shows an image's thumbnail in a texture while wanted() holds, when it can
   * be had cheaply (see ManagerImage.thumbnailAvailable).
   *
   * @param id Texture id.
   * @param texture Texture to show it in.
   * @param url Object URL of the image.
   * @param wanted Tells whether the texture still waits for its full image.
   * @param swap Puts an image into the texture.
   */
  show(id: string, texture: THREE.Texture, url: string, wanted: () => boolean, swap: (image: unknown) => void): void {
    const current = this.previews.get(id);
    if (current?.url === url) {
      if (current.image !== null && texture.image !== current.image) swap(current.image);
      return;
    }
    this.release(id);
    const manager = getImageManager();
    const handle = manager.thumbnailAvailable(url) ? manager.acquireThumbnail(url) : null;
    if (handle === null) return;
    const preview: TextureMapPreview = { url, handle, image: null };
    this.previews.set(id, preview);
    const apply = (image: ImageBitmap | HTMLImageElement): void => {
      preview.image = image;
      swap(image);
    };
    handle.onReady((thumbnail) => {
      if (thumbnail === null || this.previews.get(id) !== preview || !wanted()) return;
      // Already decoded (the browser had it, or the worker kept the pixels): swap this turn.
      if (thumbnail.image !== undefined) return apply(thumbnail.image);
      this.decode(thumbnail.blob, (image) => {
        if (this.previews.get(id) !== preview || !wanted()) return void image.removeAttribute?.('src');
        thumbnail.image = image;
        apply(image);
      });
    });
  }

  /**
   * Tells whether a texture shows (or is about to show) a thumbnail.
   *
   * @param id Texture id.
   * @returns True while a preview is held.
   */
  has(id: string): boolean {
    return this.previews.has(id);
  }

  /**
   * Tells whether a texture already shows its thumbnail (the decoded image is
   * in the THREE.Texture this turn).
   *
   * @param id Texture id.
   * @returns True when the thumbnail pixels have been swapped in.
   */
  shown(id: string): boolean {
    return this.previews.get(id)?.image != null;
  }

  /**
   * Lets go of a texture's thumbnail (its full image is shown now, or it shows
   * something else).
   *
   * @param id Texture id.
   */
  release(id: string): void {
    const preview = this.previews.get(id);
    if (preview === undefined) return;
    this.previews.delete(id);
    preview.handle.release();
  }

  /** Lets go of every thumbnail. */
  clear(): void {
    [...this.previews.keys()].forEach((id) => this.release(id));
  }
}

/**
 * Decodes a thumbnail into an image element (as full images are loaded).
 *
 * @param blob Thumbnail file.
 * @param done Receives the loaded image; not called when it fails.
 */
export function textureMapPreviewDecode(blob: Blob, done: (image: HTMLImageElement) => void): void {
  if (typeof Image === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.onload = () => {
    URL.revokeObjectURL(url);
    done(image);
  };
  image.onerror = () => URL.revokeObjectURL(url);
  image.src = url;
}
