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
export const VR_HAND_SLEEVE_FADE_FROM = 0.22;
export const VR_HAND_SLEEVE_FADE_TO = 0.47;

/**
 * Where along the unit sleeve the cloth starts darkening, and how dark it is
 * where it has dissolved (so the dither's last grains sit on a dark color).
 */
const VR_HAND_SLEEVE_DARK_FROM = 0.0;
const VR_HAND_SLEEVE_DARK_END = 0.35;

/**
 * Dither grains around and along the unit sleeve: about a millimeter each on a
 * forearm-sized sleeve, so the grains stay put on the cloth (no shimmer as the
 * head moves) yet read as a fine dissolve.
 */
export const VR_HAND_SLEEVE_GRAINS_AROUND = 256;
export const VR_HAND_SLEEVE_GRAINS_ALONG = 160;

/**
 * Interleaved gradient noise over the sleeve's grain cells: an even, blue-noise
 * like dither threshold fixed to the cloth (no texture).
 */
const VR_HAND_SLEEVE_DITHER = [
  'vec2 sleeveCell = floor(vec2(',
  `(atan(vSleeveObject.z, vSleeveObject.x) * 0.15915494 + 0.5) * ${VR_HAND_SLEEVE_GRAINS_AROUND}.0,`,
  `vSleeveObject.y * ${VR_HAND_SLEEVE_GRAINS_ALONG}.0));`,
  'float sleeveGrain = fract(52.9829189 * fract(dot(sleeveCell, vec2(0.06711056, 0.00583715))));',
].join(' ');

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
 * sleeve darkens and dissolves toward its back end with a fine dither fixed to
 * the cloth that writes depth like any solid: no sorting, no visible open end.
 * The full-arm upper sleeve fades smoothly close to the eyes instead.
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
    transparent: fade === 'near',
  });
  material.onBeforeCompile = fade === 'back' ? vrHandSleeveBackFade : vrHandSleeveNearFade;
  return material;
}

/**
 * Darkens and dissolves the sleeve along its length toward the back end.
 *
 * @param shader Shader about to compile.
 */
export function vrHandSleeveBackFade(shader: VrHandShaderSource): void {
  const from = VR_HAND_SLEEVE_FADE_FROM.toFixed(3);
  const to = VR_HAND_SLEEVE_FADE_TO.toFixed(3);
  const darkFrom = VR_HAND_SLEEVE_DARK_FROM.toFixed(3);
  const dark = VR_HAND_SLEEVE_DARK_END.toFixed(3);
  const varyings = 'varying float vSleeveAlong;\nvarying vec3 vSleeveObject;\n';
  shader.vertexShader = `${varyings}${shader.vertexShader}`.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\nvSleeveAlong = position.y;\nvSleeveObject = position;',
  );
  const keep = `float sleeveKeep = 1.0 - smoothstep(${from}, ${to}, vSleeveAlong);`;
  const dissolve = `if (sleeveKeep < 1.0) { ${VR_HAND_SLEEVE_DITHER} if (sleeveKeep < sleeveGrain) discard; }`;
  shader.fragmentShader = `${varyings}${shader.fragmentShader}`
    .replace('#include <alphahash_fragment>', `${keep}\n${dissolve}\n#include <alphahash_fragment>`)
    .replace(
      '#include <opaque_fragment>',
      `outgoingLight *= mix(1.0, ${dark}, smoothstep(${darkFrom}, ${to}, vSleeveAlong));\n#include <opaque_fragment>`,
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
