import type { SolidBrushCollection } from './solid_brush_collection.js';
import type { SolidBrushInstance } from './solid_brush_instance.js';
import type { SolidModelOpsHost } from './solid_model_ops.js';
import type { SolidModelRebuildPipeline } from './solid_model_rebuild_pipeline.js';
import { brushRemovalDirtySeedsMark } from './solid_brush_removal_dirty.js';

/**
 * Unregisters brushes that leave for another solid model while keeping their
 * preview meshes in the scene, drops their compiler caches and marks the
 * brushes they touched as partial CSG seeds. Does not rebuild.
 *
 * @param host Solid model host.
 * @param pipeline Rebuild pipeline for cache invalidation.
 * @param brushes Brush collection to remove from.
 * @param brushIds Brush instance ids that leave the model.
 * @returns Released brush instances in the given order.
 */
export function brushTransferRelease(
  host: SolidModelOpsHost,
  pipeline: SolidModelRebuildPipeline,
  brushes: SolidBrushCollection,
  brushIds: readonly string[],
): SolidBrushInstance[] {
  const leaving = new Set(brushIds);
  const touchPeers = brushIds.flatMap((id) => pipeline.getCachedTouchPeerIds(id)).filter((id) => !leaving.has(id));
  const compiledPreviously = brushIds.every((id) => pipeline.compileOrderLastContainsBrush(id));
  const released = brushTransferReleaseFromList(pipeline, brushes, brushIds);
  if (released.length > 0) brushRemovalDirtySeedsMark(host, touchPeers, compiledPreviously);
  return released;
}

/**
 * Removes brushes from the evaluation list and drops their compiler caches.
 *
 * @param pipeline Rebuild pipeline for cache invalidation.
 * @param brushes Brush collection to remove from.
 * @param brushIds Brush instance ids that leave the model.
 * @returns Removed brush instances.
 */
function brushTransferReleaseFromList(
  pipeline: SolidModelRebuildPipeline,
  brushes: SolidBrushCollection,
  brushIds: readonly string[],
): SolidBrushInstance[] {
  const released: SolidBrushInstance[] = [];
  for (const brushId of brushIds) {
    const brush = brushes.removeBrushFromList(brushId);
    if (!brush) continue;
    pipeline.invalidateBrush(brushId);
    released.push(brush);
  }
  return released;
}
