import { describe, expect, it } from 'vitest';
import {
  vrHandSkinMaterial,
  vrHandSleeveBackFade,
  vrHandSleeveMaterial,
  vrHandSleeveNearFade,
} from '@/vr/hands/vr_hand_materials.js';

/**
 * Builds a stand-in shader source with the chunks the fades patch.
 *
 * @returns Source.
 */
function source(): { vertexShader: string; fragmentShader: string } {
  return {
    vertexShader: 'v\n#include <begin_vertex>\nw',
    fragmentShader: 'a\n#include <alphahash_fragment>\nb\n#include <opaque_fragment>',
  };
}

describe('VR hand sleeve materials', () => {
  it('darkens the short sleeve into a cuff and fades it out smoothly by alpha to coverage, no dither', () => {
    const material = vrHandSleeveMaterial('back');
    expect(material.transparent).toBe(false);
    expect(material.alphaToCoverage).toBe(true);
    expect(material.normalMap).toBeNull();
    const shader = source();
    vrHandSleeveBackFade(shader);
    expect(shader.vertexShader).toContain('vSleeveAlong = position.y;');
    const fade = shader.fragmentShader.indexOf('diffuseColor.a *= 1.0 - smoothstep(0.220, 0.470, vSleeveAlong)');
    expect(fade).toBeGreaterThan(0);
    expect(fade).toBeLessThan(shader.fragmentShader.indexOf('#include <alphahash_fragment>'));
    expect(shader.fragmentShader).not.toContain('discard');
    const dark = shader.fragmentShader.indexOf('outgoingLight *= mix(1.0, 0.200');
    expect(dark).toBeGreaterThan(fade);
    expect(dark).toBeLessThan(shader.fragmentShader.indexOf('#include <opaque_fragment>'));
  });

  it('gives skin and sleeves the look shading with their own program cache keys', () => {
    const skin = vrHandSkinMaterial(0xffffff, false);
    const back = vrHandSleeveMaterial('back');
    expect(skin.customProgramCacheKey()).toContain('vr-look-skin');
    expect(back.customProgramCacheKey()).toBe('vr-sleeve-back|vr-look-cloth');
    expect(vrHandSleeveMaterial('near').customProgramCacheKey()).not.toBe(back.customProgramCacheKey());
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
