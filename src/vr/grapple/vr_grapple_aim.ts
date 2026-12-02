import * as THREE from 'three';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import { PLAYER_GRAPPLE_RANGE_METERS } from '@/player/grapple/player_grapple_constants.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';

/** Aim line and reticle color while the beam would hook (the beam's cyan). */
export const VR_GRAPPLE_AIM_HOOK = 0x42d9ff;

/** Aim line color while nothing is in reach. */
export const VR_GRAPPLE_AIM_MISS = 0xf4f1e8;

/** Length of the aim line when nothing is in reach (meters). */
export const VR_GRAPPLE_AIM_MISS_METERS = 25;

/** Reticle ring radii (meters). */
const VR_GRAPPLE_AIM_RETICLE_INNER = 0.07;
const VR_GRAPPLE_AIM_RETICLE_OUTER = 0.11;

/** Lifts the reticle off the surface so it does not flicker in it (meters). */
const VR_GRAPPLE_AIM_LIFT = 0.01;

/** Ring axis before it is turned to the surface. */
const VR_GRAPPLE_AIM_RING_AXIS = new THREE.Vector3(0, 0, 1);

/**
 * Shows where the grapple beam would go while the finger rests on (or starts to
 * pull) the grapple trigger: a thin line from the hand to the landing point and
 * a ring lying on the surface there. The line turns pale and ends in the air
 * when nothing is in reach.
 */
export class VrGrappleAim {
  readonly line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  readonly reticle: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly positions = new Float32Array(6);
  private readonly attribute = new THREE.BufferAttribute(this.positions, 3);
  private readonly end = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  /**
   * Builds the hidden line and reticle.
   *
   * @param layer Helper layer.
   */
  constructor(private readonly layer: PlayerHelperLayer) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.attribute);
    const lineMaterial = new THREE.LineBasicMaterial({ color: VR_GRAPPLE_AIM_HOOK, transparent: true, opacity: 0.8 });
    this.line = new THREE.Line(geometry, lineMaterial);
    this.line.name = 'VR Grapple Aim';
    this.line.frustumCulled = false;
    const ring = new THREE.RingGeometry(VR_GRAPPLE_AIM_RETICLE_INNER, VR_GRAPPLE_AIM_RETICLE_OUTER, 32);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: VR_GRAPPLE_AIM_HOOK, side: THREE.DoubleSide });
    this.reticle = new THREE.Mesh(ring, ringMaterial);
    this.reticle.name = 'VR Grapple Reticle';
    this.hide();
    layer.helperAdd(this.line);
    layer.helperAdd(this.reticle);
  }

  /**
   * Aims from a hand and shows where the beam would hook.
   *
   * @param world Level collision.
   * @param origin Hand aim origin.
   * @param direction Unit aim direction.
   * @returns True when the beam would hook.
   */
  show(world: PlayerCollisionWorld, origin: THREE.Vector3, direction: THREE.Vector3): boolean {
    const hit = world.raycastNearest(origin, direction, PLAYER_GRAPPLE_RANGE_METERS);
    if (hit) this.end.copy(hit.point);
    else this.end.copy(origin).addScaledVector(direction, VR_GRAPPLE_AIM_MISS_METERS);
    this.lineSet(origin, this.end, hit !== null);
    this.reticle.visible = hit !== null;
    if (hit) this.reticlePlace(hit.point, hit.normal);
    return hit !== null;
  }

  /** Hides the line and the reticle. */
  hide(): void {
    this.line.visible = false;
    this.reticle.visible = false;
  }

  /** Removes and frees the line and the reticle. */
  dispose(): void {
    this.layer.helperRemove(this.line);
    this.layer.helperRemove(this.reticle);
    this.line.geometry.dispose();
    this.line.material.dispose();
    this.reticle.geometry.dispose();
    this.reticle.material.dispose();
  }

  /**
   * Moves the line between two points.
   *
   * @param from Start.
   * @param to End.
   * @param hooks True when the beam would hook.
   */
  private lineSet(from: THREE.Vector3, to: THREE.Vector3, hooks: boolean): void {
    from.toArray(this.positions, 0);
    to.toArray(this.positions, 3);
    this.attribute.needsUpdate = true;
    this.line.material.color.setHex(hooks ? VR_GRAPPLE_AIM_HOOK : VR_GRAPPLE_AIM_MISS);
    this.line.material.opacity = hooks ? 0.8 : 0.35;
    this.line.visible = true;
  }

  /**
   * Lays the reticle on the surface.
   *
   * @param point Landing point.
   * @param normal Surface normal.
   */
  private reticlePlace(point: THREE.Vector3, normal: THREE.Vector3): void {
    this.turn.setFromUnitVectors(VR_GRAPPLE_AIM_RING_AXIS, normal);
    this.reticle.quaternion.copy(this.turn);
    this.reticle.position.copy(point).addScaledVector(normal, VR_GRAPPLE_AIM_LIFT);
  }
}
