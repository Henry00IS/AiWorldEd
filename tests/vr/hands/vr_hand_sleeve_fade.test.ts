import { describe, expect, it } from 'vitest';
import { vrHandSleeveNearFade } from '@/vr/hands/vr_hand_view.js';

describe('vrHandSleeveNearFade', () => {
  it('fades the cloth by view distance before the alpha is used', () => {
    const shader = { fragmentShader: 'a\n#include <alphahash_fragment>\nb' };
    vrHandSleeveNearFade(shader);
    const fade = shader.fragmentShader.indexOf('smoothstep(0.120, 0.320, length(vViewPosition))');
    expect(fade).toBeGreaterThan(0);
    expect(fade).toBeLessThan(shader.fragmentShader.indexOf('#include <alphahash_fragment>'));
  });
});
