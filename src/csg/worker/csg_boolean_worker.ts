import {
  csgBooleanWireReplyBuild,
  csgBooleanWireReplyTransferables,
  type CsgBooleanWireReply,
  type CsgBooleanWireRequest,
} from './csg_boolean_wire.js';

/** The worker's own scope. */
const csgBooleanWorkerScope = self as unknown as {
  onmessage: ((event: MessageEvent<CsgBooleanWireRequest>) => void) | null;
  postMessage(message: CsgBooleanWireReply, transfer: ArrayBuffer[]): void;
};

/**
 * Runs one boolean request, answering with null triangles when it throws.
 *
 * @param request Boolean request.
 * @returns Reply for the main thread.
 */
function csgBooleanWorkerAnswer(request: CsgBooleanWireRequest): CsgBooleanWireReply {
  try {
    return csgBooleanWireReplyBuild(request);
  } catch {
    return { id: request.id, positions: null, triangleSourceSlots: null, normals: null, edges: [] };
  }
}

csgBooleanWorkerScope.onmessage = (event) => {
  const reply = csgBooleanWorkerAnswer(event.data);
  csgBooleanWorkerScope.postMessage(reply, csgBooleanWireReplyTransferables(reply));
};
