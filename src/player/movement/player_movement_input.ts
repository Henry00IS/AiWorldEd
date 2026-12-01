import type { ManagerInput } from '@/input/manager_input.js';
import { PLAYER_RUN_SPEED_METERS_PER_SECOND, PLAYER_WALK_SPEED_METERS_PER_SECOND } from '@/player/player_constants.js';

/** Horizontal move axes from WASD, scaled to unit length when diagonal. */
export interface PlayerMoveAxes {
  forward: number;
  right: number;
}

/**
 * Movement input that does not come from the keyboard, such as VR thumbsticks:
 * analog axes, a wanted speed and the jump button.
 */
export interface PlayerMovementControls {
  /** Marks the object as movement controls rather than the keyboard. */
  readonly isPlayerMovementControls: true;

  /**
   * Reads the move axes relative to the look yaw.
   *
   * @returns Forward/right axes in [-1, 1].
   */
  moveAxesRead(): PlayerMoveAxes;

  /**
   * Reads the wanted horizontal speed.
   *
   * @returns Speed in meters per second.
   */
  moveSpeedRead(): number;

  /**
   * Reads whether jump is held.
   *
   * @returns True while jump is held (edge handled by the body).
   */
  jumpHeldRead(): boolean;
}

/** Where the body reads its movement from: the keyboard or other controls. */
export type PlayerMovementSource = ManagerInput | PlayerMovementControls;

/**
 * Tells whether a movement source is non-keyboard controls.
 *
 * @param source Movement source.
 * @returns True for PlayerMovementControls.
 */
function playerMovementIsControls(source: PlayerMovementSource): source is PlayerMovementControls {
  return 'isPlayerMovementControls' in source;
}

/**
 * Reads the move axes: WASD from physical key positions, or the controls' own
 * axes.
 *
 * @param source Keyboard input manager or movement controls.
 * @returns Normalized forward/right axes in [-1, 1].
 */
export function playerMovementReadAxes(source: PlayerMovementSource): PlayerMoveAxes {
  if (playerMovementIsControls(source)) return source.moveAxesRead();
  return playerMovementReadKeyboardAxes(source);
}

/**
 * Reads WASD axes from physical key positions.
 *
 * @param inputManager Shared input manager.
 * @returns Normalized forward/right axes in [-1, 1].
 */
function playerMovementReadKeyboardAxes(inputManager: ManagerInput): PlayerMoveAxes {
  let forward = 0;
  let right = 0;
  if (inputManager.isPhysicalKeyDown('KeyW')) {
    forward += 1;
  }
  if (inputManager.isPhysicalKeyDown('KeyS')) {
    forward -= 1;
  }
  if (inputManager.isPhysicalKeyDown('KeyD')) {
    right += 1;
  }
  if (inputManager.isPhysicalKeyDown('KeyA')) {
    right -= 1;
  }
  return normalizeMoveAxes(forward, right);
}

/**
 * Resolves walk or run speed from the Shift key state, or the controls' wanted
 * speed.
 *
 * @param source Keyboard input manager or movement controls.
 * @returns Target horizontal speed in meters per second.
 */
export function playerMovementResolveSpeed(source: PlayerMovementSource): number {
  if (playerMovementIsControls(source)) return source.moveSpeedRead();
  if (source.isShiftDown()) {
    return PLAYER_RUN_SPEED_METERS_PER_SECOND;
  }
  return PLAYER_WALK_SPEED_METERS_PER_SECOND;
}

/**
 * Returns whether jump is held: Space, or the controls' jump button.
 *
 * @param source Keyboard input manager or movement controls.
 * @returns True while jump is held (edge handled by caller).
 */
export function playerMovementIsJumpHeld(source: PlayerMovementSource): boolean {
  if (playerMovementIsControls(source)) return source.jumpHeldRead();
  return source.isKeyDown('Space');
}

/**
 * Normalizes diagonal axes so diagonal movement is not faster.
 *
 * @param forward Forward axis before normalize.
 * @param right Right axis before normalize.
 * @returns Unit-length axes when non-zero.
 */
function normalizeMoveAxes(forward: number, right: number): PlayerMoveAxes {
  const lengthSquared = forward * forward + right * right;
  if (lengthSquared <= 1 || lengthSquared < 1e-12) {
    return { forward, right };
  }
  const inverseLength = 1 / Math.sqrt(lengthSquared);
  return {
    forward: forward * inverseLength,
    right: right * inverseLength,
  };
}
