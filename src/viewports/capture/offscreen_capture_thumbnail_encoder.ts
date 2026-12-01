import { ThumbnailWebpEncoder } from '@/viewports/capture/thumbnail_webp_encoder.js';

/** WebP quality of thumbnails; the same as the worker's. */
const OFFSCREEN_CAPTURE_THUMBNAIL_ENCODER_QUALITY = 0.8;

/**
 * Encodes level file thumbnails as WebP in a worker, or on the main thread
 * where the worker cannot run (the desktop app); see
 * {@link ThumbnailWebpEncoder}.
 */
export class OffscreenCaptureThumbnailEncoder extends ThumbnailWebpEncoder {
  /** Creates the encoder; the worker starts on first use. */
  constructor() {
    super({
      worker: () => new Worker(new URL('./offscreen_capture_thumbnail_worker.ts', import.meta.url), { type: 'module' }),
      quality: OFFSCREEN_CAPTURE_THUMBNAIL_ENCODER_QUALITY,
    });
  }
}
