import * as THREE from 'three';
import { VR_HAND_TIPS } from './vr_hand_joints.js';
import type { VrHandPose } from './vr_hand_pose.js';

/** Glow size around a lit fingertip, as a share of the tip's radius. */
const VR_HAND_TIP_GLOW_SCALE = 3.0;

/** Glow strength (added light). */
const VR_HAND_TIP_GLOW_STRENGTH = 1.5;

/**
 * Halo shader: brightest where it faces the eye, fading to nothing at its rim,
 * drawn toward the eye by about its radius so the key and the finger it glows
 * on don't swallow it.
 */
const VR_HAND_TIP_GLOW_VERTEX = `
varying float vFacing;
void main() {
  vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vec4 center = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float radius = length(instanceMatrix[0].xyz);
  vec3 normalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vFacing = abs(dot(normalView, normalize(-view.xyz)));
  view.xyz += normalize(-center.xyz) * radius * 0.9;
  gl_Position = projectionMatrix * view;
}`;

/** Halo shader: soft falloff of added light. */
const VR_HAND_TIP_GLOW_FRAGMENT = `
uniform vec3 glowColor;
uniform float strength;
varying float vFacing;
void main() {
  float glow = pow(vFacing, 2.5) * strength;
  gl_FragColor = vec4(glowColor * glow, 1.0);
}`;

/**
 * Builds the halo material: added light that never writes depth, hidden by
 * whatever stands in front of it (another finger).
 *
 * @param color Glow color.
 * @returns Material.
 */
export function vrHandTipGlowMaterial(color: THREE.ColorRepresentation): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { glowColor: { value: new THREE.Color(color) }, strength: { value: VR_HAND_TIP_GLOW_STRENGTH } },
    vertexShader: VR_HAND_TIP_GLOW_VERTEX,
    fragmentShader: VR_HAND_TIP_GLOW_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Soft orange halos around lit fingertips (a key or button under them): one
 * instanced draw of added light, so a press reads at a glance.
 */
export class VrHandTipGlow {
  readonly mesh: THREE.InstancedMesh;
  private readonly lit = new Uint8Array(VR_HAND_TIPS.length);
  private readonly matrix = new THREE.Matrix4();
  private readonly point = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();

  /** @param color Glow color. */
  constructor(color: THREE.ColorRepresentation) {
    const material = vrHandTipGlowMaterial(color);
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), material, VR_HAND_TIPS.length);
    this.mesh.name = 'VR Fingertip Glow';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /**
   * Lights or darkens a fingertip.
   *
   * @param tip Finger, thumb first.
   * @param isLit Whether it glows.
   */
  set(tip: number, isLit: boolean): void {
    this.lit[tip] = isLit ? 1 : 0;
  }

  /**
   * Tells whether a fingertip glows.
   *
   * @param tip Finger, thumb first.
   * @returns True when lit.
   */
  isLit(tip: number): boolean {
    return this.lit[tip] === 1;
  }

  /**
   * Places the halos on this frame's fingertips (dark ones shrink to nothing).
   *
   * @param pose Hand pose.
   */
  update(pose: VrHandPose): void {
    for (let tip = 0; tip < VR_HAND_TIPS.length; tip++) {
      const joint = VR_HAND_TIPS[tip] ?? 0;
      const radius = this.lit[tip] === 1 ? (pose.radii[joint] ?? 0) * VR_HAND_TIP_GLOW_SCALE : 0;
      pose.copyJointTo(joint, this.point);
      this.matrix.compose(this.point, this.turn, this.size.setScalar(radius));
      this.mesh.setMatrixAt(tip, this.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Frees the geometry and material. */
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
