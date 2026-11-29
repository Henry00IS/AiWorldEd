import type * as THREE from 'three';
import type { SolidScriptEdgeFacts, SolidScriptFaceFacts } from './solid_script_geometry.js';

/**
 * Builds the facts of an edge first seen on one face.
 *
 * @param index Edge number.
 * @param start Corner it starts at.
 * @param end Corner it ends at.
 * @param face Face it was first seen on.
 * @returns Edge facts.
 */
export function solidScriptGeometryEdgeFacts(
  index: number,
  start: THREE.Vector3,
  end: THREE.Vector3,
  face: SolidScriptFaceFacts,
): SolidScriptEdgeFacts {
  return {
    index,
    start: start.clone(),
    end: end.clone(),
    center: start.clone().add(end).multiplyScalar(0.5),
    length: start.distanceTo(end),
    direction: end.clone().sub(start).normalize(),
    faces: [face, null],
  };
}

/**
 * Picks the biggest or smallest faces, keeping face order.
 *
 * @param faces Faces to pick from.
 * @param by Biggest or smallest.
 * @param count How many to keep.
 * @returns Picked faces, in face order.
 */
export function solidScriptGeometryPickBySize(
  faces: readonly SolidScriptFaceFacts[],
  by: 'biggest' | 'smallest',
  count: number,
): SolidScriptFaceFacts[] {
  const sorted = [...faces].sort((a, b) => (by === 'biggest' ? b.area - a.area : a.area - b.area));
  const kept = new Set(sorted.slice(0, count));
  return faces.filter((face) => kept.has(face));
}
