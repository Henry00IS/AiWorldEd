import {
  VR_LOCOMOTION_SNAP_TURN_ENGAGE,
  VR_LOCOMOTION_SNAP_TURN_RADIANS,
  VR_LOCOMOTION_SNAP_TURN_REARM,
} from './vr_locomotion_constants.js';

/**
 * Snap turning from a thumbstick: pushing it sideways past the engage travel
 * turns once by 45 degrees, and the stick has to come back near the center
 * before it turns again.
 */
export class VrLocomotionSnapTurn {
  private isArmed = true;

  /**
   * Reads this frame's sideways stick travel.
   *
   * @param stickX Thumbstick right travel, -1 to 1.
   * @param isBlocked True while the stick is used for something else.
   * @returns Yaw change in radians (positive turns left), or 0.
   */
  update(stickX: number, isBlocked: boolean): number {
    const travel = Math.abs(stickX);
    if (travel < VR_LOCOMOTION_SNAP_TURN_REARM) {
      this.isArmed = true;
      return 0;
    }
    if (!this.isArmed || isBlocked || travel < VR_LOCOMOTION_SNAP_TURN_ENGAGE) return 0;
    this.isArmed = false;
    return -Math.sign(stickX) * VR_LOCOMOTION_SNAP_TURN_RADIANS;
  }

  /** Waits for the stick to center before the next turn. */
  disarm(): void {
    this.isArmed = false;
  }
}
