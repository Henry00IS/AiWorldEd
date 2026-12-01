import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ThumbnailWebpEncoder,
  thumbnailWebpMainEncode,
  type ThumbnailWebpWorkerRequest,
} from '@/viewports/capture/thumbnail_webp_encoder.js';

/** A worker stand-in that records what it was sent. */
class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  readonly posted: { message: ThumbnailWebpWorkerRequest; transfer: unknown }[] = [];
  terminated = false;

  postMessage(message: ThumbnailWebpWorkerRequest, transfer?: unknown): void {
    this.posted.push({ message, transfer });
  }

  terminate(): void {
    this.terminated = true;
  }

  answer(id: number, blob: Blob | null): void {
    this.onmessage?.({ data: { id, blob } } as MessageEvent);
  }

  loadFail(): void {
    this.onerror?.(new Event('error'));
  }
}

/** A bitmap stand-in. */
function bitmapFake(): ImageBitmap & { close: ReturnType<typeof vi.fn> } {
  return { width: 4, height: 4, close: vi.fn() } as unknown as ImageBitmap & { close: ReturnType<typeof vi.fn> };
}

/** Builds an encoder over fake workers and a fake main-thread encoder. */
function encoderFake(create?: () => FakeWorker) {
  const workers: FakeWorker[] = [];
  const mainBlob = new Blob(['main'], { type: 'image/webp' });
  const mainEncode = vi.fn(async () => mainBlob);
  const worker = vi.fn(() => {
    const made = create ? create() : new FakeWorker();
    workers.push(made);
    return made as unknown as Worker;
  });
  const encoder = new ThumbnailWebpEncoder({ worker, quality: 0.8, mainEncode, waitMs: 1000 });
  return { encoder, workers, worker, mainEncode, mainBlob };
}

describe('ThumbnailWebpEncoder', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('returns the worker image, copies the bitmap rather than transferring it, and closes it', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { encoder, workers, mainEncode } = encoderFake();
    const bitmap = bitmapFake();
    const pending = encoder.encode(bitmap);
    const sent = workers[0]!.posted[0]!;
    expect(sent.transfer).toBeUndefined();
    expect(sent.message.bitmap).toBe(bitmap);
    const blob = new Blob(['worker']);
    workers[0]!.answer(sent.message.id, blob);
    await expect(pending).resolves.toBe(blob);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(mainEncode).not.toHaveBeenCalled();
  });

  it('encodes on the main thread when the worker script fails to load (desktop app)', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { encoder, workers, worker, mainEncode, mainBlob } = encoderFake();
    const first = bitmapFake();
    const pending = encoder.encode(first);
    workers[0]!.loadFail();
    await expect(pending).resolves.toBe(mainBlob);
    expect(mainEncode).toHaveBeenCalledWith(first, 0.8);
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(workers[0]!.terminated).toBe(true);
    const second = bitmapFake();
    await expect(encoder.encode(second)).resolves.toBe(mainBlob);
    expect(worker).toHaveBeenCalledTimes(1);
    expect(second.close).toHaveBeenCalledTimes(1);
  });

  it('encodes on the main thread when the worker cannot be created', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { encoder, mainEncode, mainBlob } = encoderFake(() => {
      throw new Error('blocked');
    });
    const bitmap = bitmapFake();
    await expect(encoder.encode(bitmap)).resolves.toBe(mainBlob);
    expect(mainEncode).toHaveBeenCalledTimes(1);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('encodes on the main thread without workers at all', async () => {
    vi.stubGlobal('Worker', undefined);
    const { encoder, worker, mainBlob } = encoderFake();
    await expect(encoder.encode(bitmapFake())).resolves.toBe(mainBlob);
    expect(worker).not.toHaveBeenCalled();
  });

  it('encodes on the main thread when the worker answers without an image', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { encoder, workers, mainEncode, mainBlob } = encoderFake();
    const bitmap = bitmapFake();
    const pending = encoder.encode(bitmap);
    workers[0]!.answer(workers[0]!.posted[0]!.message.id, null);
    await expect(pending).resolves.toBe(mainBlob);
    expect(mainEncode).toHaveBeenCalledTimes(1);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('gives up on a silent worker and encodes every waiting thumbnail on the main thread', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', FakeWorker);
    const { encoder, workers, mainEncode, mainBlob } = encoderFake();
    const first = encoder.encode(bitmapFake());
    const second = encoder.encode(bitmapFake());
    vi.advanceTimersByTime(1000);
    await expect(first).resolves.toBe(mainBlob);
    await expect(second).resolves.toBe(mainBlob);
    expect(mainEncode).toHaveBeenCalledTimes(2);
    expect(workers[0]!.terminated).toBe(true);
  });

  it('returns null when the main thread cannot encode either', async () => {
    vi.stubGlobal('Worker', undefined);
    const bitmap = bitmapFake();
    const encoder = new ThumbnailWebpEncoder({
      worker: () => new FakeWorker() as unknown as Worker,
      quality: 0.8,
      mainEncode: async () => {
        throw new Error('no canvas');
      },
    });
    await expect(encoder.encode(bitmap)).resolves.toBeNull();
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });
});

describe('thumbnailWebpMainEncode', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('draws the bitmap into an OffscreenCanvas and asks for WebP at the quality', async () => {
    const drawImage = vi.fn();
    const blob = new Blob(['x'], { type: 'image/webp' });
    const convertToBlob = vi.fn(async () => blob);
    const sizes: number[][] = [];
    class FakeOffscreenCanvas {
      constructor(width: number, height: number) {
        sizes.push([width, height]);
      }
      getContext() {
        return { drawImage };
      }
      convertToBlob = convertToBlob;
    }
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
    const bitmap = bitmapFake();
    await expect(thumbnailWebpMainEncode(bitmap, 0.8)).resolves.toBe(blob);
    expect(sizes).toEqual([[4, 4]]);
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0);
    expect(convertToBlob).toHaveBeenCalledWith({ type: 'image/webp', quality: 0.8 });
    expect(bitmap.close).not.toHaveBeenCalled();
  });
});
