/** Request to encode one thumbnail, as the thumbnail workers take it. */
export interface ThumbnailWebpWorkerRequest {
  id: number;
  bitmap: ImageBitmap;
}

/** Encoded thumbnail, or null when encoding failed, as the workers answer. */
export interface ThumbnailWebpWorkerReply {
  id: number;
  blob: Blob | null;
}

/** Starts the encoding worker; may throw, or return a worker that fails to load. */
export type ThumbnailWebpWorkerCreate = () => Worker;

/** Encodes a bitmap on the main thread without closing it. */
export type ThumbnailWebpMainEncode = (bitmap: ImageBitmap, quality: number) => Promise<Blob | null>;

/** Longest wait for a worker answer before the worker counts as broken. */
export const THUMBNAIL_WEBP_WORKER_WAIT_MS = 5000;

/** A request the worker has not answered yet. */
interface ThumbnailWebpPending {
  bitmap: ImageBitmap;
  resolve: (blob: Blob | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Options of a thumbnail encoder. */
export interface ThumbnailWebpEncoderOptions {
  /** Starts the worker. */
  worker: ThumbnailWebpWorkerCreate;
  /** WebP quality, 0 to 1. */
  quality: number;
  /** Main-thread encoder used without a working worker. */
  mainEncode?: ThumbnailWebpMainEncode;
  /** Longest wait for a worker answer in milliseconds. */
  waitMs?: number;
}

/**
 * Encodes thumbnails as WebP in a worker, and on the main thread whenever the
 * worker cannot: when it cannot start, fails to load its script, stays silent
 * or answers without an image. The desktop app bundles its view with Bun, which
 * leaves `new URL('./x_worker.ts', import.meta.url)` as it is, so its worker
 * scripts do not exist and every thumbnail goes the main-thread way there. The
 * bitmap is copied to the worker (not transferred), so it is still at hand for
 * the main thread when the worker fails; it is closed once encoded.
 */
export class ThumbnailWebpEncoder {
  private readonly create: ThumbnailWebpWorkerCreate;
  private readonly quality: number;
  private readonly mainEncode: ThumbnailWebpMainEncode;
  private readonly waitMs: number;
  private worker: Worker | null | undefined;
  private nextId = 1;
  private readonly waiting = new Map<number, ThumbnailWebpPending>();

  /**
   * Creates the encoder; the worker starts on first use.
   *
   * @param options Worker, quality and fallback.
   */
  constructor(options: ThumbnailWebpEncoderOptions) {
    this.create = options.worker;
    this.quality = options.quality;
    this.mainEncode = options.mainEncode ?? thumbnailWebpMainEncode;
    this.waitMs = options.waitMs ?? THUMBNAIL_WEBP_WORKER_WAIT_MS;
  }

  /**
   * Encodes a bitmap and closes it.
   *
   * @param bitmap Thumbnail pixels; closed once encoded.
   * @returns WebP image, or null when it could not be encoded.
   */
  encode(bitmap: ImageBitmap): Promise<Blob | null> {
    const worker = this.workerGet();
    if (worker === null) return this.mainEncodeClose(bitmap);
    const id = this.nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.fail(), this.waitMs);
      this.waiting.set(id, { bitmap, resolve, timer });
      try {
        const request: ThumbnailWebpWorkerRequest = { id, bitmap };
        worker.postMessage(request);
      } catch {
        this.fail();
      }
    });
  }

  /** Stops the worker; waiting thumbnails are encoded on the main thread. */
  dispose(): void {
    this.fail();
  }

  /**
   * Starts the worker on first use.
   *
   * @returns Worker, or null when it cannot be used.
   */
  private workerGet(): Worker | null {
    if (this.worker !== undefined) return this.worker;
    if (typeof Worker === 'undefined') return (this.worker = null);
    try {
      const worker = this.create();
      worker.onmessage = (event: MessageEvent<ThumbnailWebpWorkerReply>) => this.reply(event.data);
      worker.onerror = () => this.fail();
      this.worker = worker;
    } catch {
      this.worker = null;
    }
    return this.worker;
  }

  /**
   * Hands an encoded image to its caller, or encodes on the main thread when
   * the worker had none.
   *
   * @param reply Worker reply.
   */
  private reply(reply: ThumbnailWebpWorkerReply): void {
    const pending = this.waiting.get(reply.id);
    if (pending === undefined) return;
    this.waiting.delete(reply.id);
    clearTimeout(pending.timer);
    if (reply.blob === null) {
      void this.mainEncodeClose(pending.bitmap).then(pending.resolve);
      return;
    }
    pending.bitmap.close();
    pending.resolve(reply.blob);
  }

  /**
   * Stops using a broken worker and encodes every waiting thumbnail on the main
   * thread.
   */
  private fail(): void {
    this.worker?.terminate();
    this.worker = null;
    const waiting = [...this.waiting.values()];
    this.waiting.clear();
    for (const pending of waiting) {
      clearTimeout(pending.timer);
      void this.mainEncodeClose(pending.bitmap).then(pending.resolve);
    }
  }

  /**
   * Encodes on the main thread and closes the bitmap.
   *
   * @param bitmap Thumbnail pixels.
   * @returns WebP image, or null.
   */
  private async mainEncodeClose(bitmap: ImageBitmap): Promise<Blob | null> {
    try {
      return await this.mainEncode(bitmap, this.quality);
    } catch {
      return null;
    } finally {
      bitmap.close();
    }
  }
}

/**
 * Encodes a bitmap as WebP on the main thread: through an OffscreenCanvas, else
 * a canvas element. A 256 px thumbnail takes a few milliseconds.
 *
 * @param bitmap Thumbnail pixels; left open.
 * @param quality WebP quality, 0 to 1.
 * @returns WebP image, or null when no canvas could encode it.
 */
export async function thumbnailWebpMainEncode(bitmap: ImageBitmap, quality: number): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (context !== null) {
      context.drawImage(bitmap, 0, 0);
      return await canvas.convertToBlob({ type: 'image/webp', quality });
    }
  }
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  if (context === null) return null;
  context.drawImage(bitmap, 0, 0);
  return await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
}
