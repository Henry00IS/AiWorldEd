import * as THREE from 'three';

/** Crease angle of wireframe overlays and mesh outlines in degrees. */
export const UTILS_EDGES_THRESHOLD_OUTLINE_DEGREES = 1;

/** Crease angle of selection outlines in degrees. */
export const UTILS_EDGES_THRESHOLD_SELECTION_DEGREES = 20;

/**
 * Edge positions of one geometry at one crease angle, and what they were built
 * from.
 */
interface UtilsEdgesPositionsEntry {
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  positionVersion: number;
  index: THREE.BufferAttribute | null;
  indexVersion: number;
  positions: Float32Array;
}

/** Edge positions per geometry, per crease angle in degrees. */
const UTILS_EDGES_POSITIONS_CACHE = new WeakMap<THREE.BufferGeometry, Map<number, UtilsEdgesPositionsEntry>>();

/**
 * Returns the line segment positions THREE.EdgesGeometry draws for a geometry
 * at a crease angle, building them once per geometry edit so every viewport and
 * helper outlining the same mesh shares one build. The array is shared: read
 * it, never write it.
 *
 * @param geometry Source geometry.
 * @param thresholdDegrees Crease angle in degrees.
 * @returns Flat segment endpoint positions.
 */
export function utilsEdgesPositionsCached(geometry: THREE.BufferGeometry, thresholdDegrees: number): Float32Array {
  const entry = UTILS_EDGES_POSITIONS_CACHE.get(geometry)?.get(thresholdDegrees);
  if (entry !== undefined && utilsEdgesPositionsEntryIsCurrent(entry, geometry)) return entry.positions;
  const positions = utilsEdgesPositionsBuild(geometry, thresholdDegrees);
  utilsEdgesPositionsSeed(geometry, thresholdDegrees, positions);
  return positions;
}

/**
 * Stores edge positions built elsewhere (a worker) for a geometry as it is now.
 *
 * @param geometry Source geometry.
 * @param thresholdDegrees Crease angle in degrees.
 * @param positions Flat segment endpoint positions, in the geometry's space.
 */
export function utilsEdgesPositionsSeed(
  geometry: THREE.BufferGeometry,
  thresholdDegrees: number,
  positions: Float32Array,
): void {
  let byAngle = UTILS_EDGES_POSITIONS_CACHE.get(geometry);
  if (byAngle === undefined) {
    byAngle = new Map();
    UTILS_EDGES_POSITIONS_CACHE.set(geometry, byAngle);
  }
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  byAngle.set(thresholdDegrees, {
    position,
    positionVersion: utilsEdgesPositionsVersion(position),
    index,
    indexVersion: index?.version ?? -1,
    positions,
  });
}

/**
 * Builds a line segment geometry over the cached edge positions.
 *
 * @param geometry Source geometry.
 * @param thresholdDegrees Crease angle in degrees.
 * @returns New geometry sharing the cached positions; disposing it keeps them.
 */
export function utilsEdgesGeometryCached(
  geometry: THREE.BufferGeometry,
  thresholdDegrees: number,
): THREE.BufferGeometry {
  const edges = new THREE.BufferGeometry();
  edges.setAttribute('position', new THREE.BufferAttribute(utilsEdgesPositionsCached(geometry, thresholdDegrees), 3));
  return edges;
}

/**
 * Builds edge positions with THREE.EdgesGeometry.
 *
 * @param geometry Source geometry.
 * @param thresholdDegrees Crease angle in degrees.
 * @returns Flat segment endpoint positions.
 */
export function utilsEdgesPositionsBuild(geometry: THREE.BufferGeometry, thresholdDegrees: number): Float32Array {
  const edges = new THREE.EdgesGeometry(geometry, thresholdDegrees);
  const position = edges.getAttribute('position');
  const positions = position ? new Float32Array(position.array as ArrayLike<number>) : new Float32Array(0);
  edges.dispose();
  return positions;
}

/**
 * Whether cached edges still match the geometry's positions and index.
 *
 * @param entry Cached entry.
 * @param geometry Source geometry.
 * @returns True when no attribute was replaced or edited since.
 */
function utilsEdgesPositionsEntryIsCurrent(entry: UtilsEdgesPositionsEntry, geometry: THREE.BufferGeometry): boolean {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (entry.position !== position || entry.index !== index) return false;
  if (entry.positionVersion !== utilsEdgesPositionsVersion(position)) return false;
  return entry.indexVersion === (index?.version ?? -1);
}

/**
 * Returns an attribute's edit count.
 *
 * @param attribute Position attribute.
 * @returns Version, or -1 when absent or interleaved.
 */
function utilsEdgesPositionsVersion(
  attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined,
): number {
  return attribute instanceof THREE.BufferAttribute ? attribute.version : -1;
}
