import type * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import { VR_LOCOMOTION_TELEPORT_ENGAGE, VR_LOCOMOTION_TELEPORT_RELEASE } from './vr_locomotion_constants.js';
import { VrLocomotionTeleportArc, type VrTeleportRaycaster } from './vr_locomotion_teleport_arc.js';
import { VrLocomotionTeleportView } from './vr_locomotion_teleport_view.js';

/**
 * Teleporting with a thumbstick: pushing it forward aims an arc from the hand,
 * letting it go jumps to where the arc lands when the player can stand there.
 */
export class VrLocomotionTeleport {
  readonly arc = new VrLocomotionTeleportArc();
  private readonly view: VrLocomotionTeleportView;
  private isAiming = false;

  /**
   * Creates the teleport with its hidden aim view.
   *
   * @param layer Helper layer for the aim.
   */
  constructor(layer: PlayerHelperLayer) {
    this.view = new VrLocomotionTeleportView(layer);
  }

  /**
   * Tells whether the arc is being aimed.
   *
   * @returns True while aiming.
   */
  getIsAiming(): boolean {
    return this.isAiming;
  }

  /**
   * Reads this frame's stick and aims.
   *
   * @param stickY Stick forward travel.
   * @param origin Hand position.
   * @param direction Unit hand aim direction.
   * @param raycaster Level rays.
   * @returns Landing spot to jump to this frame, or null.
   */
  update(
    stickY: number,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    raycaster: VrTeleportRaycaster,
  ): THREE.Vector3 | null {
    if (!this.isAiming && stickY < VR_LOCOMOTION_TELEPORT_ENGAGE) return null;
    this.isAiming = true;
    if (stickY < VR_LOCOMOTION_TELEPORT_RELEASE) return this.aimEnd();
    this.arc.compute(origin, direction, raycaster);
    this.view.show(this.arc);
    return null;
  }

  /** Stops aiming without jumping. */
  cancel(): void {
    this.isAiming = false;
    this.view.hide();
  }

  /**
   * Ends the aim and returns the spot when it is valid.
   *
   * @returns Landing spot, or null.
   */
  private aimEnd(): THREE.Vector3 | null {
    this.cancel();
    return this.arc.hasHit && this.arc.isValid ? this.arc.target : null;
  }

  /** Removes the aim view. */
  dispose(): void {
    this.view.dispose();
  }
}
