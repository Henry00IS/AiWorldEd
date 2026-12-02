import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  vrHandSleeveKnitHeight,
  vrHandSleeveNormalMap,
  vrHandSleeveNormalTexels,
} from '@/vr/hands/vr_hand_sleeve_texture.js';

describe('VR sleeve knit normal map', () => {
  it('raises ribs along the sleeve with stitches in them, wrapping seamlessly', () => {
    expect(vrHandSleeveKnitHeight(0, 0)).toBeCloseTo(1);
    expect(vrHandSleeveKnitHeight(0.125, 0)).toBeCloseTo(0);
    expect(vrHandSleeveKnitHeight(1, 0.3)).toBeCloseTo(vrHandSleeveKnitHeight(0, 0.3));
    expect(vrHandSleeveKnitHeight(0.2, 1)).toBeCloseTo(vrHandSleeveKnitHeight(0.2, 0));
  });

  it('encodes unit tangent normals that mostly face out and tiles around the sleeve', () => {
    const texels = vrHandSleeveNormalTexels();
    let tilted = 0;
    for (let index = 0; index < texels.length; index += 4) {
      const normal = new THREE.Vector3(texels[index] ?? 0, texels[index + 1] ?? 0, texels[index + 2] ?? 0)
        .divideScalar(255)
        .multiplyScalar(2)
        .subScalar(1);
      expect(normal.length()).toBeCloseTo(1, 1);
      expect(normal.z).toBeGreaterThan(0.2);
      if (normal.z < 0.95) tilted++;
    }
    expect(tilted).toBeGreaterThan(texels.length / 4 / 4);
    const map = vrHandSleeveNormalMap();
    expect(map.wrapS).toBe(THREE.RepeatWrapping);
    expect(map.repeat.x).toBeGreaterThan(1);
    map.dispose();
  });
});
