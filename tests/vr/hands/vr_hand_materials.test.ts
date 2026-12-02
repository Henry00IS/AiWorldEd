import { describe, expect, it } from 'vitest';
import {
  VR_HAND_SLEEVE_GRAINS_ALONG,
  VR_HAND_SLEEVE_GRAINS_AROUND,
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
  it('darkens and dissolves the short sleeve along its length with a fine dither that writes depth', () => {
    const material = vrHandSleeveMaterial('back');
    expect(material.transparent).toBe(false);
    expect(material.normalMap).toBeNull();
    const shader = source();
    vrHandSleeveBackFade(shader);
    expect(shader.vertexShader).toContain('vSleeveAlong = position.y;');
    expect(shader.vertexShader).toContain('vSleeveObject = position;');
    const fade = shader.fragmentShader.indexOf('1.0 - smoothstep(0.220, 0.470, vSleeveAlong)');
    expect(fade).toBeGreaterThan(0);
    expect(shader.fragmentShader).not.toContain('gl_FragCoord');
    expect(shader.fragmentShader).toContain(`* ${VR_HAND_SLEEVE_GRAINS_AROUND}.0`);
    expect(shader.fragmentShader).toContain(`vSleeveObject.y * ${VR_HAND_SLEEVE_GRAINS_ALONG}.0`);
    expect(shader.fragmentShader.indexOf('discard')).toBeLessThan(
      shader.fragmentShader.indexOf('#include <alphahash_fragment>'),
    );
    const dark = shader.fragmentShader.indexOf('outgoingLight *= mix(1.0, 0.350');
    expect(dark).toBeGreaterThan(fade);
    expect(dark).toBeLessThan(shader.fragmentShader.indexOf('#include <opaque_fragment>'));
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
