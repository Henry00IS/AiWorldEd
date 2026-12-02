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
 * The face normal being spread to a triangle's corners (shared scratch, so
 * passing it around boxes no numbers).
 */
const VR_HAND_FACE = new Float64Array(3);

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
  VR_HAND_FACE[0] = uy * vz - uz * vy;
  VR_HAND_FACE[1] = uz * vx - ux * vz;
  VR_HAND_FACE[2] = ux * vy - uy * vx;
  vrHandNormalAdd(n, a);
  vrHandNormalAdd(n, b);
  vrHandNormalAdd(n, c);
}

/**
 * Adds the current face normal to one vertex's normal.
 *
 * @param n Normals.
 * @param vertex Vertex.
 */
function vrHandNormalAdd(n: THREE.TypedArray, vertex: number): void {
  n[vertex * 3] = (n[vertex * 3] ?? 0) + (VR_HAND_FACE[0] ?? 0);
  n[vertex * 3 + 1] = (n[vertex * 3 + 1] ?? 0) + (VR_HAND_FACE[1] ?? 0);
  n[vertex * 3 + 2] = (n[vertex * 3 + 2] ?? 0) + (VR_HAND_FACE[2] ?? 0);
}

/**
 * Makes every normal unit length (zero ones stay zero).
 *
 * @param n Normals.
 */
function vrHandNormalsUnit(n: THREE.TypedArray): void {
  for (let index = 0; index < n.length; index += 3) {
    const x = n[index] ?? 0;
    const y = n[index + 1] ?? 0;
    const z = n[index + 2] ?? 0;
    const squared = x * x + y * y + z * z;
    if (squared === 0) continue;
    const scale = 1 / Math.sqrt(squared);
    n[index] = x * scale;
    n[index + 1] = y * scale;
    n[index + 2] = z * scale;
  }
}
