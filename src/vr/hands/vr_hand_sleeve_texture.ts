import * as THREE from 'three';

/** Normal map size (texels a side). */
const VR_HAND_SLEEVE_TEXTURE_SIZE = 64;

/** Knit ribs around the sleeve and stitch rows along it, per texture tile. */
const VR_HAND_SLEEVE_RIBS = 4;
const VR_HAND_SLEEVE_STITCHES = 6;

/** How many texture tiles go around and along the sleeve. */
export const VR_HAND_SLEEVE_TEXTURE_REPEAT = new THREE.Vector2(12, 7);

/**
 * Height of the knit at a point of a texture tile: raised ribs running along
 * the sleeve, each rib a column of rounded stitches.
 *
 * @param u Around the sleeve, 0 to 1.
 * @param v Along the sleeve, 0 to 1.
 * @returns Height from 0 to 1.
 */
export function vrHandSleeveKnitHeight(u: number, v: number): number {
  const rib = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * VR_HAND_SLEEVE_RIBS);
  const stitch = 0.5 + 0.5 * Math.cos((v * VR_HAND_SLEEVE_STITCHES + ((u * VR_HAND_SLEEVE_RIBS) % 1)) * Math.PI * 2);
  return rib * (0.7 + 0.3 * stitch);
}

/**
 * Builds the knit normal map texels from the knit height's slopes (tangent
 * space, wrapping seamlessly).
 *
 * @returns RGBA bytes.
 */
export function vrHandSleeveNormalTexels(): Uint8Array {
  const size = VR_HAND_SLEEVE_TEXTURE_SIZE;
  const texels = new Uint8Array(size * size * 4);
  const step = 1 / size;
  const normal = new THREE.Vector3();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x * step;
      const v = y * step;
      const du = vrHandSleeveKnitHeight(u + step, v) - vrHandSleeveKnitHeight(u - step, v);
      const dv = vrHandSleeveKnitHeight(u, v + step) - vrHandSleeveKnitHeight(u, v - step);
      normal.set(-du, -dv, 0.35).normalize();
      texels.set(
        [(normal.x * 0.5 + 0.5) * 255, (normal.y * 0.5 + 0.5) * 255, (normal.z * 0.5 + 0.5) * 255, 255],
        (y * size + x) * 4,
      );
    }
  return texels;
}

/**
 * Builds the sleeve's knit normal map (shared by both hands, tiled).
 *
 * @returns Texture.
 */
export function vrHandSleeveNormalMap(): THREE.DataTexture {
  const size = VR_HAND_SLEEVE_TEXTURE_SIZE;
  const texture = new THREE.DataTexture(vrHandSleeveNormalTexels(), size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.copy(VR_HAND_SLEEVE_TEXTURE_REPEAT);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
