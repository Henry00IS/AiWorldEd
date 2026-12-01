import { ThumbnailWebpEncoder } from '@/viewports/capture/thumbnail_webp_encoder.js';

/** WebP quality of thumbnails; the same as the worker's. */
const PROJECT_HISTORY_THUMBNAIL_ENCODER_QUALITY = 0.8;

/**
 * Encodes Level History thumbnails as WebP in a worker, or on the main thread
 * where the worker cannot run (the desktop app); see
 * {@link ThumbnailWebpEncoder}.
 */
export class ProjectHistoryThumbnailEncoder extends ThumbnailWebpEncoder {
  /** Creates the encoder; the worker starts on first use. */
  constructor() {
    super({
      worker: () => new Worker(new URL('./project_history_thumbnail_worker.ts', import.meta.url), { type: 'module' }),
      quality: PROJECT_HISTORY_THUMBNAIL_ENCODER_QUALITY,
    });
  }
}
