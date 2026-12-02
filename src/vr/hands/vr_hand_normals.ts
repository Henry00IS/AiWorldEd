import type * as THREE from 'three';

/**
 * Recomputes smooth vertex normals straight on the typed arrays (no attribute
 * accessors, no allocation): each triangle adds its area-weighted face normal
 * to its corners, then every normal is made unit length. Same result as three's
 * computeVertexNormals for an indexed mesh, several times cheaper.
 *
 * @param geometry Indexed geometry with a position and a normal attribute.
 */
export function vrHandNormalsCompute(geometry: THREE.BufferGeometry): void {
  const positions = geometry.getAttribute('position').array;
  const normalAttribute = geometry.getAttribute('normal');
  const normals = normalAttribute.array;
  const indices = geometry.getIndex()?.array;
  if (!indices) return;
  normals.fill(0);
  for (let index = 0; index < indices.length; index += 3) {
    vrHandFaceNormalAdd(positions, normals, indices[index] ?? 0, indices[index + 1] ?? 0, indices[index + 2] ?? 0);
  }
  vrHandNormalsUnit(normals);
  normalAttribute.needsUpdate = true;
}

/**
 * Adds one triangle's area-weighted normal to its three corners.
 *
 * @param p Positions.
 * @param n Normals.
 * @param a First corner.
 * @param b Second corner.
 * @param c Third corner.
 */
function vrHandFaceNormalAdd(p: THREE.TypedArray, n: THREE.TypedArray, a: number, b: number, c: number): void {
  const ax = p[a * 3] ?? 0;
  const ay = p[a * 3 + 1] ?? 0;
  const az = p[a * 3 + 2] ?? 0;
  const ux = (p[b * 3] ?? 0) - ax;
  const uy = (p[b * 3 + 1] ?? 0) - ay;
  const uz = (p[b * 3 + 2] ?? 0) - az;
  const vx = (p[c * 3] ?? 0) - ax;
  const vy = (p[c * 3 + 1] ?? 0) - ay;
  const vz = (p[c * 3 + 2] ?? 0) - az;
  const x = uy * vz - uz * vy;
  const y = uz * vx - ux * vz;
  const z = ux * vy - uy * vx;
  vrHandNormalAdd(n, a, x, y, z);
  vrHandNormalAdd(n, b, x, y, z);
  vrHandNormalAdd(n, c, x, y, z);
}

/**
 * Adds a vector to one vertex's normal.
 *
 * @param n Normals.
 * @param vertex Vertex.
 * @param x X.
 * @param y Y.
 * @param z Z.
 */
function vrHandNormalAdd(n: THREE.TypedArray, vertex: number, x: number, y: number, z: number): void {
  n[vertex * 3] = (n[vertex * 3] ?? 0) + x;
  n[vertex * 3 + 1] = (n[vertex * 3 + 1] ?? 0) + y;
  n[vertex * 3 + 2] = (n[vertex * 3 + 2] ?? 0) + z;
}

/**
 * Makes every normal unit length (zero ones stay zero).
 *
 * @param n Normals.
 */
function vrHandNormalsUnit(n: THREE.TypedArray): void {
  for (let index = 0; index < n.length; index += 3) {
    const length = Math.hypot(n[index] ?? 0, n[index + 1] ?? 0, n[index + 2] ?? 0);
    if (length === 0) continue;
    n[index] = (n[index] ?? 0) / length;
    n[index + 1] = (n[index + 1] ?? 0) / length;
    n[index + 2] = (n[index + 2] ?? 0) / length;
  }
}
