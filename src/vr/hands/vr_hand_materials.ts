import * as THREE from 'three';

/** Skin: slightly glossy with a warm glow standing in for light under the skin. */
const VR_HAND_SKIN_ROUGHNESS = 0.52;
const VR_HAND_SKIN_GLOW = 0x5a2412;
const VR_HAND_SKIN_GLOW_INTENSITY = 0.18;

/** Sleeve cloth: a dark blue cotton, matte, with a soft sheen at grazing angles. */
const VR_HAND_SLEEVE_COLOR = 0x2c3646;
const VR_HAND_SLEEVE_ROUGHNESS = 0.9;
const VR_HAND_SLEEVE_SHEEN = 0x7f93b4;

/**
 * Where along the unit sleeve (-0.5 at the hem, 0.5 at the back) the short
 * sleeve starts and finishes dissolving.
 */
export const VR_HAND_SLEEVE_FADE_FROM = 0.08;
export const VR_HAND_SLEEVE_FADE_TO = 0.47;

/**
 * View distances where the full-arm upper sleeve starts and finishes fading in
 * (meters).
 */
const VR_HAND_SLEEVE_NEAR_FROM = 0.12;
const VR_HAND_SLEEVE_NEAR_TO = 0.32;

/** How a sleeve fades out: at its back end, or close to the eyes. */
export type VrHandSleeveFade = 'back' | 'near';

/** Parts of a shader the sleeve fades patch. */
export interface VrHandShaderSource {
  vertexShader: string;
  fragmentShader: string;
}

/**
 * Builds a skin material.
 *
 * @param color Base color.
 * @param hasVertexColors Whether it reads vertex colors.
 * @returns Material.
 */
export function vrHandSkinMaterial(color: number, hasVertexColors: boolean): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: VR_HAND_SKIN_ROUGHNESS,
    metalness: 0,
    emissive: VR_HAND_SKIN_GLOW,
    emissiveIntensity: VR_HAND_SKIN_GLOW_INTENSITY,
    vertexColors: hasVertexColors,
  });
}

/**
 * Builds the sleeve cloth material (seen from inside at the hem too). The short
 * sleeve dissolves toward its back end with a dithered (hashed) alpha that
 * writes depth like any solid: no sorting, no visible open end. The full-arm
 * upper sleeve fades smoothly close to the eyes instead.
 *
 * @param fade How it fades.
 * @returns Material.
 */
export function vrHandSleeveMaterial(fade: VrHandSleeveFade): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color: VR_HAND_SLEEVE_COLOR,
    roughness: VR_HAND_SLEEVE_ROUGHNESS,
    metalness: 0,
    sheen: 1,
    sheenRoughness: 0.6,
    sheenColor: VR_HAND_SLEEVE_SHEEN,
    vertexColors: true,
    side: THREE.DoubleSide,
    alphaHash: fade === 'back',
    transparent: fade === 'near',
  });
  material.onBeforeCompile = fade === 'back' ? vrHandSleeveBackFade : vrHandSleeveNearFade;
  return material;
}

/**
 * Dissolves the sleeve along its length toward the back end.
 *
 * @param shader Shader about to compile.
 */
export function vrHandSleeveBackFade(shader: VrHandShaderSource): void {
  const from = VR_HAND_SLEEVE_FADE_FROM.toFixed(3);
  const to = VR_HAND_SLEEVE_FADE_TO.toFixed(3);
  shader.vertexShader = `varying float vSleeveAlong;\n${shader.vertexShader}`.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\nvSleeveAlong = position.y;',
  );
  shader.fragmentShader = `varying float vSleeveAlong;\n${shader.fragmentShader}`.replace(
    '#include <alphahash_fragment>',
    `diffuseColor.a *= 1.0 - smoothstep(${from}, ${to}, vSleeveAlong);\n#include <alphahash_fragment>`,
  );
}

/**
 * Makes the cloth dissolve close to the eyes (an arm passing right by the
 * headset would read as a huge dark shape): a smooth fade by view distance.
 *
 * @param shader Shader about to compile.
 */
export function vrHandSleeveNearFade(shader: VrHandShaderSource): void {
  const from = VR_HAND_SLEEVE_NEAR_FROM.toFixed(3);
  const to = VR_HAND_SLEEVE_NEAR_TO.toFixed(3);
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <alphahash_fragment>',
    `diffuseColor.a *= smoothstep(${from}, ${to}, length(vViewPosition));\n#include <alphahash_fragment>`,
  );
}
