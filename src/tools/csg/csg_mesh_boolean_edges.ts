import * as THREE from 'three';
import type { CsgBooleanWireEdges } from '@/csg/worker/csg_boolean_wire.js';
import { utilsEdgesPositionsSeed } from '@/utils/utils_edges_positions_cache.js';

/**
 * Hands a result mesh the outline edges the worker built, moved into the mesh's
 * recentered geometry space, so viewports and the selection outline do not
 * rebuild them on the main thread.
 *
 * @param mesh Result mesh whose position is the center its geometry was moved
 *   by.
 * @param edges Edges in the space of the triangles before recentering.
 */
export function csgMeshBooleanEdgesSeed(mesh: THREE.Mesh, edges: readonly CsgBooleanWireEdges[]): void {
  const center = mesh.position;
  for (const edge of edges) {
    const positions = edge.positions;
    for (let offset = 0; offset < positions.length; offset += 3) {
      positions[offset] = (positions[offset] ?? 0) - center.x;
      positions[offset + 1] = (positions[offset + 1] ?? 0) - center.y;
      positions[offset + 2] = (positions[offset + 2] ?? 0) - center.z;
    }
    utilsEdgesPositionsSeed(mesh.geometry, edge.thresholdDegrees, positions);
  }
}
