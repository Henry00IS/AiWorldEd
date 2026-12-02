import { csgBooleanWireReplyBuild, type CsgBooleanWireRequest } from '@/csg/worker/csg_boolean_wire.js';

/** How a fake boolean worker behaves. */
export type CsgBooleanWorkerFakeMode = 'answer' | 'error' | 'silent';

/**
 * Stands in for the boolean worker: answers each request on a later task by
 * running the worker's own reply builder, raises an error, or stays silent.
 */
export class CsgBooleanWorkerFake {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  terminated = false;
  requests = 0;

  /**
   * Creates the fake.
   *
   * @param mode Behaviour.
   */
  constructor(private readonly mode: CsgBooleanWorkerFakeMode = 'answer') {}

  /**
   * Takes one request.
   *
   * @param request Boolean request.
   */
  postMessage(request: CsgBooleanWireRequest): void {
    this.requests += 1;
    if (this.mode === 'silent') return;
    setTimeout(() => {
      if (this.mode === 'error') this.onerror?.(new Event('error'));
      else this.onmessage?.({ data: csgBooleanWireReplyBuild(request) } as MessageEvent);
    }, 0);
  }

  /** Stops the fake. */
  terminate(): void {
    this.terminated = true;
  }

  /**
   * Returns the fake typed as a worker.
   *
   * @returns This fake.
   */
  asWorker(): Worker {
    return this as unknown as Worker;
  }
}
