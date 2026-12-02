import type { PlayerMoveAxes, PlayerMovementControls } from '@/player/movement/player_movement_input.js';
import {
  VR_LOCOMOTION_RUN_SPEED_METERS_PER_SECOND,
  VR_LOCOMOTION_STICK_CURVE,
  VR_LOCOMOTION_STICK_DEADZONE,
  VR_LOCOMOTION_WALK_SPEED_METERS_PER_SECOND,
} from './vr_locomotion_constants.js';

/**
 * Removes the stick's dead zone, rescales the rest to 0..1 and applies the
 * response curve.
 *
 * @param travel Stick travel from the center.
 * @returns Scaled travel, 0 inside the dead zone.
 */
export function vrLocomotionStickScale(travel: number): number {
  if (travel <= VR_LOCOMOTION_STICK_DEADZONE) return 0;
  const linear = Math.min(1, (travel - VR_LOCOMOTION_STICK_DEADZONE) / (1 - VR_LOCOMOTION_STICK_DEADZONE));
  return linear ** VR_LOCOMOTION_STICK_CURVE;
}

/**
 * Continuous movement from a thumbstick for the play-mode body: the stick moves
 * relative to where the player looks, harder pushes walk faster, and a clicked
 * stick runs.
 */
export class VrLocomotionStickControls implements PlayerMovementControls {
  readonly isPlayerMovementControls = true;
  private readonly axes: PlayerMoveAxes = { forward: 0, right: 0 };
  private speed = 0;
  private isJumpHeld = false;

  /**
   * Takes this frame's stick and buttons.
   *
   * @param stickX Stick right travel, -1 to 1.
   * @param stickY Stick forward travel, -1 to 1.
   * @param isRunning Whether the run button is held.
   * @param isJumping Whether the jump button is held.
   */
  set(stickX: number, stickY: number, isRunning: boolean, isJumping: boolean): void {
    const travel = Math.hypot(stickX, stickY);
    const scaled = vrLocomotionStickScale(travel);
    const inverse = travel > 1e-6 ? 1 / travel : 0;
    this.axes.forward = scaled > 0 ? stickY * inverse : 0;
    this.axes.right = scaled > 0 ? stickX * inverse : 0;
    const top = isRunning ? VR_LOCOMOTION_RUN_SPEED_METERS_PER_SECOND : VR_LOCOMOTION_WALK_SPEED_METERS_PER_SECOND;
    this.speed = top * scaled;
    this.isJumpHeld = isJumping;
  }

  /** Stops moving and lets go of jump. */
  clear(): void {
    this.set(0, 0, false, false);
  }

  /** @inheritdoc */
  moveAxesRead(): PlayerMoveAxes {
    return this.axes;
  }

  /** @inheritdoc */
  moveSpeedRead(): number {
    return this.speed;
  }

  /** @inheritdoc */
  jumpHeldRead(): boolean {
    return this.isJumpHeld;
  }
}
