import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';

/**
 * Layers the vignette draws on: the headset's two eye cameras (three's XR
 * cameras see layer 1 and 2), never a desktop viewport camera (layer 0).
 */
export const VR_COMFORT_VIGNETTE_LAYERS = [1, 2] as const;

/** Speed below which artificial motion gets no vignette (m/s). */
export const VR_COMFORT_VIGNETTE_START_SPEED = 0.4;

/** Speed at which the vignette is as narrow as it gets (m/s). */
export const VR_COMFORT_VIGNETTE_FULL_SPEED = 4;

/**
 * Clear view radius without motion and at full motion (share of the eye
 * half-width).
 */
const VR_COMFORT_VIGNETTE_RADIUS_OPEN = 1.05;
const VR_COMFORT_VIGNETTE_RADIUS_NARROW = 0.55;

/** Width of the soft edge (share of the eye half-width). */
const VR_COMFORT_VIGNETTE_FEATHER = 0.35;

/** Seconds to close in when motion starts and to open up after it stops. */
const VR_COMFORT_VIGNETTE_CLOSE_SECONDS = 0.12;
const VR_COMFORT_VIGNETTE_OPEN_SECONDS = 0.35;

/** Vertex shader: a triangle covering each eye's whole view, head-locked. */
const VR_COMFORT_VIGNETTE_VERTEX = `
varying vec2 vEye;
void main() {
  vEye = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Fragment shader: black outside a soft-edged clear circle. */
const VR_COMFORT_VIGNETTE_FRAGMENT = `
uniform float radius;
uniform float feather;
uniform float strength;
varying vec2 vEye;
void main() {
  float shade = smoothstep(radius, radius + feather, length(vEye));
  gl_FragColor = vec4(0.0, 0.0, 0.0, shade * strength);
}`;

/**
 * Maps artificial motion speed to how much the comfort vignette closes in.
 *
 * @param speed Meters per second.
 * @returns 0 (open) to 1 (narrowest).
 */
export function vrComfortVignetteTarget(speed: number): number {
  const span = VR_COMFORT_VIGNETTE_FULL_SPEED - VR_COMFORT_VIGNETTE_START_SPEED;
  return Math.min(1, Math.max(0, (speed - VR_COMFORT_VIGNETTE_START_SPEED) / span));
}

/**
 * The comfort vignette: a soft dark ring around each eye's view that narrows
 * while the stick or the grapple moves the player (motion the inner ear does
 * not feel), and opens again when it stops. Drawn in clip space on the eye
 * layers only, so it is perfectly head-locked and never shows on the desktop.
 */
export class VrComfortVignette {
  private readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private strength = 0;

  /**
   * Creates the vignette (hidden).
   *
   * @param layer Helper layer.
   */
  constructor(private readonly layer: PlayerHelperLayer) {
    this.material = vrComfortVignetteMaterial();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'VR Comfort Vignette';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
    this.mesh.raycast = () => undefined;
    this.mesh.layers.disableAll();
    VR_COMFORT_VIGNETTE_LAYERS.forEach((each) => this.mesh.layers.enable(each));
    this.mesh.visible = false;
    layer.helperAdd(this.mesh);
  }

  /**
   * Eases toward the closing a motion speed asks for.
   *
   * @param target 0 (open) to 1 (narrowest).
   * @param deltaSeconds Frame time.
   */
  update(target: number, deltaSeconds: number): void {
    const seconds = target > this.strength ? VR_COMFORT_VIGNETTE_CLOSE_SECONDS : VR_COMFORT_VIGNETTE_OPEN_SECONDS;
    const ease = 1 - Math.exp(-Math.max(0, deltaSeconds) / seconds);
    this.strength += (target - this.strength) * ease;
    if (this.strength < 0.005) this.strength = 0;
    this.uniformsSet();
  }

  /** Writes the strength into the shader and hides an open vignette. */
  private uniformsSet(): void {
    const narrow = VR_COMFORT_VIGNETTE_RADIUS_NARROW - VR_COMFORT_VIGNETTE_RADIUS_OPEN;
    this.uniform('radius').value = VR_COMFORT_VIGNETTE_RADIUS_OPEN + narrow * this.strength;
    this.uniform('strength').value = Math.min(1, this.strength * 1.5);
    this.mesh.visible = this.strength > 0;
  }

  /**
   * Returns a shader uniform.
   *
   * @param name Uniform name.
   * @returns Uniform.
   */
  private uniform(name: string): THREE.IUniform<number> {
    return this.material.uniforms[name] as THREE.IUniform<number>;
  }

  /**
   * Returns how far the vignette is closed.
   *
   * @returns 0 (open) to 1.
   */
  getStrength(): number {
    return this.strength;
  }

  /**
   * Returns the vignette mesh.
   *
   * @returns Mesh.
   */
  getMesh(): THREE.Mesh {
    return this.mesh;
  }

  /** Removes the vignette. */
  dispose(): void {
    this.layer.helperRemove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * Builds the vignette shader material (no depth, blended over everything).
 *
 * @returns Material.
 */
function vrComfortVignetteMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VR_COMFORT_VIGNETTE_VERTEX,
    fragmentShader: VR_COMFORT_VIGNETTE_FRAGMENT,
    uniforms: {
      radius: { value: VR_COMFORT_VIGNETTE_RADIUS_OPEN },
      feather: { value: VR_COMFORT_VIGNETTE_FEATHER },
      strength: { value: 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
}
