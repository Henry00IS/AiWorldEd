import { desktopViewWorkerUrl } from '@/desktop/desktop_view_workers.js';
import { CsgOperation } from '@/csg/csg_operation.js';
import { CsgPolygon } from '@/csg/csg_polygon.js';
import {
  csgBooleanWirePolygonsEncode,
  csgBooleanWireRequestTransferables,
  type CsgBooleanWireReply,
  type CsgBooleanWireRequest,
} from './csg_boolean_wire.js';

/** Starts the boolean worker; may throw, or return a worker that fails to load. */
export type CsgBooleanWorkerCreate = () => Worker;

/** Longest wait for a worker answer before the worker counts as broken. */
export const CSG_BOOLEAN_WORKER_WAIT_MS = 60000;

/** A request the worker has not answered yet. */
interface CsgBooleanWorkerPending {
  resolve: (reply: CsgBooleanWireReply | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Starts the boolean worker: the worker view in the desktop app (see
 * desktop_view_workers.ts), Vite's bundled worker in the browser. Throws where
 * workers do not exist.
 *
 * @returns Worker.
 */
export function csgBooleanWorkerCreate(): Worker {
  const desktop = desktopViewWorkerUrl('csg_boolean_worker');
  if (desktop !== null) return new Worker(desktop, { type: 'module' });
  return new Worker(new URL('./csg_boolean_worker.ts', import.meta.url), { type: 'module' });
}

/**
 * Runs mesh boolean operations in a worker. A worker that cannot start, fails
 * to load, throws or stays silent is dropped, its requests answer null, and
 * {@link isAvailable} turns false so callers run on the main thread.
 */
export class CsgBooleanWorkerClient {
  private readonly create: CsgBooleanWorkerCreate;
  private readonly waitMs: number;
  private worker: Worker | null | undefined;
  private nextId = 1;
  private readonly waiting = new Map<number, CsgBooleanWorkerPending>();

  /**
   * Creates the client; the worker starts on first use.
   *
   * @param create Starts the worker.
   * @param waitMs Longest wait for an answer in milliseconds.
   */
  constructor(create: CsgBooleanWorkerCreate = csgBooleanWorkerCreate, waitMs: number = CSG_BOOLEAN_WORKER_WAIT_MS) {
    this.create = create;
    this.waitMs = waitMs;
  }

  /**
   * Whether a worker is running or can be started.
   *
   * @returns True when operations can run off the main thread.
   */
  isAvailable(): boolean {
    return this.workerGet() !== null;
  }

  /**
   * Runs a boolean operation in the worker. Polygon slots are their index in A,
   * then the length of A plus their index in B.
   *
   * @param polygonsA Polygons of solid A.
   * @param polygonsB Polygons of solid B.
   * @param operation Boolean operation.
   * @returns Result triangles, or null when the worker failed.
   */
  operate(
    polygonsA: CsgPolygon[],
    polygonsB: CsgPolygon[],
    operation: CsgOperation,
  ): Promise<CsgBooleanWireReply | null> {
    const worker = this.workerGet();
    if (worker === null) return Promise.resolve(null);
    const request: CsgBooleanWireRequest = {
      id: this.nextId++,
      operation,
      polygonsA: csgBooleanWirePolygonsEncode(polygonsA, 0),
      polygonsB: csgBooleanWirePolygonsEncode(polygonsB, polygonsA.length),
    };
    return new Promise((resolve) => {
      this.waiting.set(request.id, { resolve, timer: setTimeout(() => this.fail(), this.waitMs) });
      this.requestPost(worker, request);
    });
  }

  /** Stops the worker; waiting operations answer null. */
  dispose(): void {
    this.fail();
  }

  /**
   * Posts a request, dropping the worker when it cannot take it.
   *
   * @param worker Running worker.
   * @param request Boolean request.
   */
  private requestPost(worker: Worker, request: CsgBooleanWireRequest): void {
    try {
      worker.postMessage(request, csgBooleanWireRequestTransferables(request));
    } catch {
      this.fail();
    }
  }

  /**
   * Starts the worker on first use.
   *
   * @returns Worker, or null when it cannot be used.
   */
  private workerGet(): Worker | null {
    if (this.worker !== undefined) return this.worker;
    try {
      const worker = this.create();
      worker.onmessage = (event: MessageEvent<CsgBooleanWireReply>) => this.reply(event.data);
      worker.onerror = () => this.fail();
      this.worker = worker;
    } catch {
      this.worker = null;
    }
    return this.worker;
  }

  /**
   * Hands a reply to its caller; a reply without triangles drops the worker.
   *
   * @param reply Worker reply.
   */
  private reply(reply: CsgBooleanWireReply): void {
    const pending = this.waiting.get(reply.id);
    if (pending === undefined) return;
    this.waiting.delete(reply.id);
    clearTimeout(pending.timer);
    pending.resolve(reply.positions === null ? null : reply);
  }

  /** Stops using a broken worker and answers every waiting operation with null. */
  private fail(): void {
    this.worker?.terminate();
    this.worker = null;
    const waiting = [...this.waiting.values()];
    this.waiting.clear();
    for (const pending of waiting) {
      clearTimeout(pending.timer);
      pending.resolve(null);
    }
  }
}
