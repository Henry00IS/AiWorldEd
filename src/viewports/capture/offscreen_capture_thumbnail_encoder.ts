import { desktopViewWorkerUrl } from '@/desktop/desktop_view_workers.js';
import { ThumbnailWebpEncoder } from '@/viewports/capture/thumbnail_webp_encoder.js';

/** WebP quality of thumbnails; the same as the worker's. */
const OFFSCREEN_CAPTURE_THUMBNAIL_ENCODER_QUALITY = 0.8;

/**
 * Encodes level file thumbnails as WebP in a worker: Vite's bundled one in the
 * browser, the worker view in the desktop app (see desktop_view_workers.ts).
 * Without a working worker they are encoded on the main thread; see
 * {@link ThumbnailWebpEncoder}.
 */
export class OffscreenCaptureThumbnailEncoder extends ThumbnailWebpEncoder {
  /** Creates the encoder; the worker starts on first use. */
  constructor() {
    super({
      worker: () => {
        const desktop = desktopViewWorkerUrl('offscreen_capture_thumbnail_worker');
        if (desktop !== null) return new Worker(desktop, { type: 'module' });
        return new Worker(new URL('./offscreen_capture_thumbnail_worker.ts', import.meta.url), { type: 'module' });
      },
      quality: OFFSCREEN_CAPTURE_THUMBNAIL_ENCODER_QUALITY,
    });
  }
}
