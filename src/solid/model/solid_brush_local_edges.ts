import * as THREE from 'three';

/**
 * Edge outline built from a brush preview geometry, with what it was built
 * from.
 */
interface SolidBrushLocalEdgesEntry {
  /** Position attribute of the preview geometry when the outline was built. */
  source: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  /** Version of that attribute then. */
  sourceVersion: number;
  /** Index of the preview geometry then, and its version. */
  index: THREE.BufferAttribute | null;
  indexVersion: number;
  /** Position attribute of the outline. */
  edges: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  /** Version of the outline attribute then. */
  edgesVersion: number;
}

/** Outlines of preview geometries, so the same geometry is not outlined twice. */
const solidBrushLocalEdgesByGeometry = new WeakMap<THREE.BufferGeometry, SolidBrushLocalEdgesEntry>();

/** Edge angle threshold of brush outlines, in degrees. */
export const SOLID_BRUSH_EDGE_THRESHOLD_ANGLE = 1;

/**
 * Builds the edge outline of a brush preview geometry and remembers its
 * positions for {@link solidBrushLocalEdgePositions}.
 *
 * @param geometry Brush preview geometry.
 * @returns New outline geometry.
 */
export function solidBrushLocalEdgesBuild(geometry: THREE.BufferGeometry): THREE.EdgesGeometry {
  const edges = new THREE.EdgesGeometry(geometry, SOLID_BRUSH_EDGE_THRESHOLD_ANGLE);
  const source = geometry.getAttribute('position');
  const outline = edges.getAttribute('position');
  solidBrushLocalEdgesByGeometry.set(geometry, {
    source,
    sourceVersion: solidBrushAttributeVersion(source),
    index: geometry.index,
    indexVersion: geometry.index?.version ?? 0,
    edges: outline,
    edgesVersion: solidBrushAttributeVersion(outline),
  });
  return edges;
}

/**
 * Returns the outline position attribute of a brush preview geometry: the one
 * built earlier while the geometry and the outline are unchanged, else a fresh
 * one. Both are the same EdgesGeometry of the same positions.
 *
 * @param geometry Brush preview geometry.
 * @returns Outline positions and a dispose callback for a fresh outline.
 */
export function solidBrushLocalEdgePositions(geometry: THREE.BufferGeometry): {
  attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  dispose: () => void;
} {
  const known = solidBrushLocalEdgesByGeometry.get(geometry);
  const source = geometry.getAttribute('position');
  if (
    known &&
    known.source === source &&
    known.sourceVersion === solidBrushAttributeVersion(source) &&
    known.index === geometry.index &&
    known.indexVersion === (geometry.index?.version ?? 0) &&
    known.edgesVersion === solidBrushAttributeVersion(known.edges)
  ) {
    return { attribute: known.edges, dispose: () => {} };
  }
  const edges = new THREE.EdgesGeometry(geometry, SOLID_BRUSH_EDGE_THRESHOLD_ANGLE);
  return { attribute: edges.getAttribute('position'), dispose: () => edges.dispose() };
}

/**
 * Returns the change counter of an attribute (of its buffer when interleaved).
 *
 * @param attribute Attribute, or undefined.
 * @returns Version, 0 when missing.
 */
function solidBrushAttributeVersion(
  attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined,
): number {
  if (!attribute) return 0;
  return attribute instanceof THREE.InterleavedBufferAttribute ? attribute.data.version : attribute.version;
}
