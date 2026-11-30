import * as THREE from 'three';

/**
 * Computes the bounding box and bounding sphere of a result geometry, with the
 * same values as BufferGeometry.computeBoundingSphere followed by
 * computeBoundingBox, but in two passes over the positions instead of three:
 * the sphere's centre is the centre of that same box. Geometries this does not
 * cover (interleaved, normalized or non-float positions, morph targets, or a
 * NaN radius that Three reports) take the Three.js path.
 *
 * @param geometry Result geometry.
 */
export function solidResultBoundsCompute(geometry: THREE.BufferGeometry): void {
  const position = geometry.getAttribute('position');
  if (!solidResultBoundsPlain(geometry, position)) {
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    return;
  }
  const array = position.array as Float32Array;
  const count = position.count;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let index = 0, offset = 0; index < count; index++, offset += 3) {
    const x = array[offset]!,
      y = array[offset + 1]!,
      z = array[offset + 2]!;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  const empty = maxX < minX || maxY < minY || maxZ < minZ;
  const centerX = empty ? 0 : (minX + maxX) * 0.5;
  const centerY = empty ? 0 : (minY + maxY) * 0.5;
  const centerZ = empty ? 0 : (minZ + maxZ) * 0.5;
  let maxRadiusSq = 0;
  for (let index = 0, offset = 0; index < count; index++, offset += 3) {
    const dx = centerX - array[offset]!,
      dy = centerY - array[offset + 1]!,
      dz = centerZ - array[offset + 2]!;
    maxRadiusSq = Math.max(maxRadiusSq, dx * dx + dy * dy + dz * dz);
  }
  const radius = Math.sqrt(maxRadiusSq);
  if (Number.isNaN(radius)) {
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    return;
  }
  geometry.boundingSphere ??= new THREE.Sphere();
  geometry.boundingSphere.center.set(centerX, centerY, centerZ);
  geometry.boundingSphere.radius = radius;
  geometry.boundingBox ??= new THREE.Box3();
  geometry.boundingBox.min.set(minX, minY, minZ);
  geometry.boundingBox.max.set(maxX, maxY, maxZ);
}

/**
 * Returns whether a geometry's positions are a plain float xyz attribute
 * without morph targets.
 *
 * @param geometry Geometry.
 * @param position Its position attribute.
 * @returns True when the two-pass bounds apply.
 */
function solidResultBoundsPlain(
  geometry: THREE.BufferGeometry,
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined,
): position is THREE.BufferAttribute {
  if (!(position instanceof THREE.BufferAttribute)) return false;
  if (position.itemSize !== 3 || position.normalized) return false;
  if (!(position.array instanceof Float32Array)) return false;
  return geometry.morphAttributes.position === undefined;
}
