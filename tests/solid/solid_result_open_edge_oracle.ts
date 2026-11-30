import * as THREE from 'three';

/** Position attribute of a result mesh. */
type SolidResultPositions = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

/** Directed triangle edges that share both exact end positions. */
interface SolidResultEdgeGroup {
  reverseKey: string;
  length: number;
  count: number;
  midpoint: THREE.Vector3;
}

/**
 * Returns the total length of result mesh triangle edges that no triangle runs
 * back along between exactly the same two positions. A GPU only draws two
 * triangles without a pixel gap when their shared edge has bit-identical ends,
 * so this counts T-junctions, near-equal corners and real gaps alike.
 *
 * @param mesh Result mesh, indexed or not.
 * @param within Box to count only the edges whose midpoint lies inside, or
 *   undefined for all edges.
 * @returns Open edge length, in mesh units.
 */
export function solidResultOpenEdgeLength(mesh: THREE.Mesh, within?: THREE.Box3): number {
  const groups = solidResultEdgeGroups(mesh);
  let open = 0;
  for (const group of groups.values()) {
    if (within && !within.containsPoint(group.midpoint)) continue;
    const back = groups.get(group.reverseKey)?.count ?? 0;
    open += Math.max(0, group.count - back) * group.length;
  }
  return open;
}

/**
 * Groups the directed triangle edges of a mesh by their exact end positions,
 * skipping collapsed edges.
 *
 * @param mesh Mesh.
 * @returns Groups by edge key.
 */
function solidResultEdgeGroups(mesh: THREE.Mesh): Map<string, SolidResultEdgeGroup> {
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : position.count;
  const corner = (at: number) => (index ? index.getX(at) : at);
  const groups = new Map<string, SolidResultEdgeGroup>();
  for (let first = 0; first + 2 < count; first += 3) {
    for (let side = 0; side < 3; side++) {
      solidResultAddEdge(groups, position, corner(first + side), corner(first + ((side + 1) % 3)));
    }
  }
  return groups;
}

/**
 * Counts one directed edge into its group.
 *
 * @param groups Groups by edge key.
 * @param position Position attribute.
 * @param start Start vertex.
 * @param end End vertex.
 */
function solidResultAddEdge(
  groups: Map<string, SolidResultEdgeGroup>,
  position: SolidResultPositions,
  start: number,
  end: number,
): void {
  const startKey = solidResultPositionKey(position, start);
  const endKey = solidResultPositionKey(position, end);
  if (startKey === endKey) return;
  const key = `${startKey}|${endKey}`;
  const group = groups.get(key);
  if (group) group.count++;
  else
    groups.set(key, {
      reverseKey: `${endKey}|${startKey}`,
      length: solidResultDistance(position, start, end),
      count: 1,
      midpoint: new THREE.Vector3(
        (position.getX(start) + position.getX(end)) / 2,
        (position.getY(start) + position.getY(end)) / 2,
        (position.getZ(start) + position.getZ(end)) / 2,
      ),
    });
}

/**
 * Exact text key of a vertex position, with -0 read as 0.
 *
 * @param position Position attribute.
 * @param vertex Vertex.
 * @returns Key.
 */
function solidResultPositionKey(position: SolidResultPositions, vertex: number): string {
  return `${position.getX(vertex) + 0},${position.getY(vertex) + 0},${position.getZ(vertex) + 0}`;
}

/**
 * Distance between two vertices of a position attribute.
 *
 * @param position Position attribute.
 * @param start First vertex.
 * @param end Second vertex.
 * @returns Distance.
 */
function solidResultDistance(position: SolidResultPositions, start: number, end: number): number {
  const x = position.getX(end) - position.getX(start);
  const y = position.getY(end) - position.getY(start);
  const z = position.getZ(end) - position.getZ(start);
  return Math.sqrt(x * x + y * y + z * z);
}
