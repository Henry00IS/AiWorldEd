import { describe, expect, it } from 'vitest';
import { vrHandSleeveBackFade, vrHandSleeveMaterial, vrHandSleeveNearFade } from '@/vr/hands/vr_hand_materials.js';

/**
 * Builds a stand-in shader source with the chunks the fades patch.
 *
 * @returns Source.
 */
function source(): { vertexShader: string; fragmentShader: string } {
  return {
    vertexShader: 'v\n#include <begin_vertex>\nw',
    fragmentShader: 'a\n#include <alphahash_fragment>\nb',
  };
}

describe('VR hand sleeve materials', () => {
  it('dissolves the short sleeve along its length with a dithered alpha that writes depth', () => {
    const material = vrHandSleeveMaterial('back');
    expect(material.alphaHash).toBe(true);
    expect(material.transparent).toBe(false);
    expect(material.normalMap).toBeNull();
    const shader = source();
    vrHandSleeveBackFade(shader);
    expect(shader.vertexShader).toContain('vSleeveAlong = position.y;');
    const fade = shader.fragmentShader.indexOf('1.0 - smoothstep(0.080, 0.470, vSleeveAlong)');
    expect(fade).toBeGreaterThan(0);
    expect(fade).toBeLessThan(shader.fragmentShader.indexOf('#include <alphahash_fragment>'));
  });

  it('fades the debug upper sleeve by view distance before the alpha is used', () => {
    const material = vrHandSleeveMaterial('near');
    expect(material.transparent).toBe(true);
    const shader = source();
    vrHandSleeveNearFade(shader);
    const fade = shader.fragmentShader.indexOf('smoothstep(0.120, 0.320, length(vViewPosition))');
    expect(fade).toBeGreaterThan(0);
    expect(fade).toBeLessThan(shader.fragmentShader.indexOf('#include <alphahash_fragment>'));
  });
});
