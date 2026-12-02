import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { VR_LOOK_HARD, VR_LOOK_SKIN, vrLookShade, vrLookShadeGlsl, vrLookShadePatch } from '@/vr/look/vr_look_shade.js';

describe('VR look shading', () => {
  it('reshades the final light with a sky / ground hemisphere, a wrapped key, edge tint and rim, no textures', () => {
    const glsl = vrLookShadeGlsl(VR_LOOK_SKIN);
    expect(glsl).toContain('viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)');
    expect(glsl).toContain('outgoingLight *= mix(');
    expect(glsl).toContain('pow(1.0 - lookFacing, 2.0)');
    expect(glsl).toContain('pow(1.0 - lookFacing, 4.0)');
    expect(glsl).not.toContain('texture');
    expect(vrLookShadeGlsl(VR_LOOK_HARD)).toContain('0.000 * pow(1.0 - lookFacing, 2.0)');
  });

  it('patches just before the opaque output', () => {
    const shader = { vertexShader: '', fragmentShader: 'a\n#include <opaque_fragment>' };
    vrLookShadePatch(shader, VR_LOOK_SKIN);
    expect(shader.fragmentShader.indexOf('lookSky')).toBeGreaterThan(0);
    expect(shader.fragmentShader.indexOf('lookSky')).toBeLessThan(
      shader.fragmentShader.indexOf('#include <opaque_fragment>'),
    );
  });

  it('runs a material patch it already had first, then its own', () => {
    const material = new THREE.MeshStandardMaterial();
    const before = vi.fn((shader: { fragmentShader: string }) => (shader.fragmentShader += '\n// before'));
    material.onBeforeCompile = before;
    vrLookShade(material, VR_LOOK_HARD);
    const shader = { vertexShader: '', fragmentShader: '#include <opaque_fragment>', uniforms: {} };
    material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(before).toHaveBeenCalledTimes(1);
    expect(shader.fragmentShader).toContain('lookSky');
    expect(material.customProgramCacheKey()).toContain('vr-look-hard');
  });
});
