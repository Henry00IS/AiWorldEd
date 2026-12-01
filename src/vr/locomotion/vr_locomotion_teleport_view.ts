import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import { VR_LOCOMOTION_TELEPORT_ARC_MAX_POINTS } from './vr_locomotion_constants.js';
import type { VrLocomotionTeleportArc } from './vr_locomotion_teleport_arc.js';

/** Radius of one bead of the arc. */
const VR_TELEPORT_BEAD_RADIUS_METERS = 0.012;

/** Radius of the landing ring. */
const VR_TELEPORT_RING_RADIUS_METERS = 0.32;

/**
 * Draws the teleport aim: beads along the arc (one instanced draw) and a ring
 * where it lands, orange where the player can stand and red where not.
 */
export class VrLocomotionTeleportView {
  readonly root = new THREE.Group();
  private readonly beads: THREE.InstancedMesh;
  private readonly ring: THREE.Mesh;
  private readonly beadMaterial = new THREE.MeshBasicMaterial({ color: VR_THEME.accent });
  private readonly ringMaterial = new THREE.MeshBasicMaterial({ color: VR_THEME.accent, side: THREE.DoubleSide });
  private readonly matrix = new THREE.Matrix4();

  /**
   * Creates the hidden view on a helper layer.
   *
   * @param layer Helper layer.
   */
  constructor(private readonly layer: PlayerHelperLayer) {
    const bead = new THREE.SphereGeometry(VR_TELEPORT_BEAD_RADIUS_METERS, 8, 6);
    this.beads = new THREE.InstancedMesh(bead, this.beadMaterial, VR_LOCOMOTION_TELEPORT_ARC_MAX_POINTS);
    this.beads.frustumCulled = false;
    this.beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const ringGeometry = new THREE.RingGeometry(
      VR_TELEPORT_RING_RADIUS_METERS * 0.8,
      VR_TELEPORT_RING_RADIUS_METERS,
      40,
    );
    ringGeometry.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ringGeometry, this.ringMaterial);
    this.root.name = 'VR Teleport Aim';
    this.root.add(this.beads, this.ring);
    this.root.visible = false;
    layer.helperAdd(this.root);
  }

  /**
   * Shows the arc.
   *
   * @param arc Traced arc.
   */
  show(arc: VrLocomotionTeleportArc): void {
    this.root.visible = true;
    const color = arc.isValid ? VR_THEME.accent : VR_THEME.invalid;
    this.beadMaterial.color.setHex(color);
    this.ringMaterial.color.setHex(color);
    for (let index = 0; index < arc.pointCount; index++) {
      const offset = index * 3;
      this.matrix.makeTranslation(arc.points[offset]!, arc.points[offset + 1]!, arc.points[offset + 2]!);
      this.beads.setMatrixAt(index, this.matrix);
    }
    this.beads.count = arc.pointCount;
    this.beads.instanceMatrix.needsUpdate = true;
    this.ring.visible = arc.hasHit;
    this.ring.position.copy(arc.target).y += 0.01;
  }

  /** Hides the arc. */
  hide(): void {
    this.root.visible = false;
  }

  /** Removes the view and frees its GPU data. */
  dispose(): void {
    this.layer.helperRemove(this.root);
    this.beads.geometry.dispose();
    this.beads.dispose();
    this.ring.geometry.dispose();
    this.beadMaterial.dispose();
    this.ringMaterial.dispose();
  }
}
