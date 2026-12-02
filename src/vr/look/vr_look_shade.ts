import * as THREE from 'three';
import type { VrHandShaderSource } from '@/vr/hands/vr_hand_materials.js';

/**
 * A cheap "lit by the room" look for things held close to the eyes. The editor
 * lights the scene with a headlight from the eyes plus ambient, which leaves
 * hands and the toolgun flat; this adds, per pixel and with no extra lights or
 * textures: a sky / ground hemisphere, a wrapped key from the same direction as
 * the editor's shared directional light, a warm under-skin tint at grazing
 * edges and a faint sky rim. About a dozen ALU ops, no texture reads.
 */
export interface VrLookShade {
  /** Cache key, unique per setting. */
  key: string;
  /** Multiplier where the surface faces up (sky). */
  sky: THREE.ColorRepresentation;
  /** Multiplier where the surface faces down (ground bounce). */
  ground: THREE.ColorRepresentation;
  /** How much the wrapped key light shades: 0 off, 1 full. */
  keyAmount: number;
  /** Tint at grazing edges (light scattered under the skin). */
  edgeTint: THREE.ColorRepresentation;
  /** How strong the edge tint is. */
  edge: number;
  /** Sky rim brightness at the silhouette. */
  rim: number;
}

/**
 * Key direction in world space: the editor's shared directional light at (5,
 * 10, 5).
 */
export const VR_LOOK_KEY_DIRECTION = new THREE.Vector3(5, 10, 5).normalize();

/**
 * View-space up and key directions, shared by every look-shaded material and
 * set once a frame from the headset camera (both eyes share its rotation), so
 * no pixel transforms a direction.
 */
export const VR_LOOK_UNIFORMS = {
  vrLookUp: { value: new THREE.Vector3(0, 1, 0) },
  vrLookKey: { value: VR_LOOK_KEY_DIRECTION.clone() },
};

/** Inverse camera matrix scratch. */
const lookInverse = new THREE.Matrix4();

/**
 * Turns the shared directions into the camera's view space for this frame.
 *
 * @param camera Headset camera.
 */
export function vrLookViewSet(camera: THREE.Camera): void {
  camera.updateMatrixWorld();
  lookInverse.copy(camera.matrixWorld).invert();
  VR_LOOK_UNIFORMS.vrLookUp.value.set(0, 1, 0).transformDirection(lookInverse);
  VR_LOOK_UNIFORMS.vrLookKey.value.copy(VR_LOOK_KEY_DIRECTION).transformDirection(lookInverse);
}

/**
 * How far the key light wraps around past the terminator (0 hard, 1
 * half-Lambert).
 */
const VR_LOOK_KEY_WRAP = 0.6;

/** Skin: cool sky, warm dim ground bounce, red under-skin edges, soft rim. */
export const VR_LOOK_SKIN: VrLookShade = {
  key: 'skin',
  sky: 0xf2f4ff,
  ground: 0x84645a,
  keyAmount: 0.85,
  edgeTint: 0xff5a3c,
  edge: 0.5,
  rim: 0.16,
};

/** Cloth: like skin with no under-skin tint and a duller rim. */
export const VR_LOOK_CLOTH: VrLookShade = { ...VR_LOOK_SKIN, key: 'cloth', ground: 0x5a5f6a, edge: 0, rim: 0.1 };

/** Painted metal and plastic (toolgun): neutral, a crisper rim. */
export const VR_LOOK_HARD: VrLookShade = {
  key: 'hard',
  sky: 0xf4f6ff,
  ground: 0x50525a,
  keyAmount: 0.85,
  edgeTint: 0xffffff,
  edge: 0,
  rim: 0.22,
};

/**
 * Formats a color as a GLSL vec3.
 *
 * @param color Color.
 * @returns GLSL literal.
 */
function glslColor(color: THREE.ColorRepresentation): string {
  const c = new THREE.Color(color);
  return `vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)})`;
}

/**
 * Builds the GLSL that reshades `outgoingLight` in view space.
 *
 * @param shade Settings.
 * @returns GLSL lines.
 */
export function vrLookShadeGlsl(shade: VrLookShade): string {
  const wrap = VR_LOOK_KEY_WRAP.toFixed(3);
  return [
    'float lookFacing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);',
    'float lookSky = smoothstep(0.0, 1.0, dot(normal, vrLookUp) * 0.5 + 0.5);',
    `float lookWrap = clamp((dot(normal, vrLookKey) + ${wrap}) / ${(1 + VR_LOOK_KEY_WRAP).toFixed(3)}, 0.0, 1.0);`,
    `outgoingLight *= mix(${glslColor(shade.ground)}, ${glslColor(shade.sky)}, lookSky);`,
    `outgoingLight *= mix(1.0, 0.4 + 0.9 * lookWrap, ${shade.keyAmount.toFixed(3)});`,
    `outgoingLight = mix(outgoingLight, outgoingLight * ${glslColor(shade.edgeTint)}, ${shade.edge.toFixed(3)} * pow(1.0 - lookFacing, 2.0));`,
    `outgoingLight += vec3(${shade.rim.toFixed(3)}) * pow(1.0 - lookFacing, 4.0) * lookSky;`,
  ].join('\n');
}

/** A shader about to compile, with its uniforms when three passes them. */
export interface VrLookShaderSource extends VrHandShaderSource {
  /** Uniforms. */
  uniforms?: Record<string, THREE.IUniform>;
}

/**
 * Patches a shader so its final color gets the look shading.
 *
 * @param shader Shader about to compile.
 * @param shade Settings.
 */
export function vrLookShadePatch(shader: VrLookShaderSource, shade: VrLookShade): void {
  Object.assign(shader.uniforms ?? {}, VR_LOOK_UNIFORMS);
  shader.fragmentShader = `uniform vec3 vrLookUp;\nuniform vec3 vrLookKey;\n${shader.fragmentShader}`.replace(
    '#include <opaque_fragment>',
    `${vrLookShadeGlsl(shade)}\n#include <opaque_fragment>`,
  );
}

/**
 * Gives a lit material the look shading, after any patch it already has, and a
 * program cache key that tells the settings apart.
 *
 * @param material Standard or physical material.
 * @param shade Settings.
 * @returns The same material.
 */
export function vrLookShade<T extends THREE.MeshStandardMaterial>(material: T, shade: VrLookShade): T {
  const before = material.onBeforeCompile.bind(material);
  const cacheKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    vrLookShadePatch(shader, shade);
  };
  material.customProgramCacheKey = () => `${cacheKey()}|vr-look-${shade.key}`;
  return material;
}
