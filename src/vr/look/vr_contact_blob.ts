import * as THREE from 'three';
import { VR_THEME } from '@/vr/vr_theme.js';

/** How one kind of caster's contact shadow looks. */
export interface VrContactShape {
  /** Shadow radius at contact (meters). */
  radius: number;
  /** Height above the surface where the shadow has faded out (meters). */
  reach: number;
  /** Darkness at contact, 0..1. */
  strength: number;
  /** How much wider the shadow is at full reach (share of its radius). */
  spread: number;
  /** A light color to glow with instead of darkening (for dark surfaces). */
  glow?: number;
  /**
   * Lands straight below the caster instead of along the key light: light from
   * the caster itself, or the soft occlusion at a resting toy's base.
   */
  isStraight?: boolean;
}

/** A hand's palm: a soft shadow that firms up as the hand comes down. */
export const VR_CONTACT_HAND: VrContactShape = { radius: 0.05, reach: 0.45, strength: 0.5, spread: 1.4 };

/**
 * The index fingertip over a bench or pad key: a small warm glow on the dark
 * key that tightens and brightens before contact (a dark dot is lost on dark
 * keys).
 */
export const VR_CONTACT_TIP: VrContactShape = {
  radius: 0.022,
  reach: 0.09,
  strength: 0.9,
  spread: 1.8,
  glow: VR_THEME.laser,
  isStraight: true,
};

/** The toolgun, in a hand or on the bench. */
export const VR_CONTACT_TOOLGUN: VrContactShape = { radius: 0.06, reach: 0.45, strength: 0.45, spread: 1.4 };

/**
 * A thrown toy, scaled by its own size: soft occlusion right under it, darkest
 * as it rests.
 */
export const VR_CONTACT_TOY: VrContactShape = { radius: 1.6, reach: 1.4, strength: 0.7, spread: 0.6, isStraight: true };

/** How deep a caster may sink into a surface and still cast (pressing a key). */
const VR_CONTACT_SINK = 0.02;

/** Lift above the surface against z-fighting (meters). */
export const VR_CONTACT_LIFT = 0.0015;

/** A blob's size and darkness. */
export interface VrContactLook {
  /** Diameter (meters). */
  size: number;
  /** Opacity, 0..1. */
  opacity: number;
  /** Glow color, or null for a shadow. */
  glow: number | null;
}

/**
 * Sizes and darkens a contact shadow by the caster's height: dark and tight at
 * contact, wider and fainter higher up, gone past the reach.
 *
 * @param height Caster height above the surface.
 * @param shape Shadow shape.
 * @param scale Size of the caster (1 for fixed-size casters).
 * @returns Look, or null when it casts nothing.
 */
export function vrContactLook(height: number, shape: VrContactShape, scale = 1): VrContactLook | null {
  if (height < -VR_CONTACT_SINK || height > shape.reach) return null;
  const t = THREE.MathUtils.clamp(height / shape.reach, 0, 1);
  const size = 2 * shape.radius * scale * (1 + shape.spread * t);
  return { size, opacity: shape.strength * (1 - t) * (1 - t), glow: shape.glow ?? null };
}

/**
 * Builds the shared soft round falloff: opaque in the middle, smooth to zero at
 * the rim (32 × 32, one byte per texel).
 *
 * @returns Texture.
 */
export function vrContactFalloff(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let index = 0; index < size * size; index++) {
    const x = ((index % size) + 0.5) / size - 0.5;
    const y = (Math.floor(index / size) + 0.5) / size - 0.5;
    const t = THREE.MathUtils.clamp(1 - Math.hypot(x, y) * 2, 0, 1);
    data.fill(Math.round(255 * t * t * (3 - 2 * t)), index * 4, index * 4 + 4);
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.needsUpdate = true;
  return texture;
}

/**
 * One contact shadow: a dark soft disc lying on a surface (or a soft glow),
 * drawn after the solids with no depth write.
 */
export class VrContactBlob {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  /**
   * Creates the disc.
   *
   * @param geometry Shared unit plane lying flat (+Y up).
   * @param falloff Shared falloff.
   */
  constructor(geometry: THREE.PlaneGeometry, falloff: THREE.Texture) {
    const material = new THREE.MeshBasicMaterial({
      color: 0x000000,
      alphaMap: falloff,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'VR Contact Shadow';
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  /**
   * Lays the disc on a surface.
   *
   * @param point Surface point (world).
   * @param normal Surface normal (world, unit).
   * @param look Size and darkness.
   */
  place(point: THREE.Vector3, normal: THREE.Vector3, look: VrContactLook): void {
    this.mesh.position.copy(point).addScaledVector(normal, VR_CONTACT_LIFT);
    this.mesh.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, normal);
    this.mesh.scale.setScalar(look.size);
    this.mesh.material.opacity = look.opacity;
    this.mesh.material.color.setHex(look.glow ?? 0x000000);
    this.mesh.material.blending = look.glow === null ? THREE.NormalBlending : THREE.AdditiveBlending;
    this.mesh.visible = true;
  }

  /** Frees its material. */
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
  }
}
