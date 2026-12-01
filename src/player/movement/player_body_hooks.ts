import type { ManagerInput } from '@/input/manager_input.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import type { PlayerLookState } from '@/player/look/player_look_state.js';
import type { PlayerBodyState } from './player_body_state.js';

/**
 * Decides the pull on the body and which way is up for it: world gravity, or
 * the gravity boots' surface gravity.
 */
export interface PlayerBodyGravity {
  /**
   * Runs before the body moves: writes the acceleration and may turn the body's
   * up.
   *
   * @param body Body.
   * @param world Collision world.
   * @param look Look state (where the player looks).
   * @param deltaSeconds Step in seconds.
   */
  prepare(body: PlayerBodyState, world: PlayerCollisionWorld, look: PlayerLookState, deltaSeconds: number): void;
  /**
   * Runs after the body moved: may carry it onto another surface.
   *
   * @param body Body.
   * @param world Collision world.
   */
  settle(body: PlayerBodyState, world: PlayerCollisionWorld): void;
}

/**
 * A way of holding on that takes over the body's motion: climbing a wall or
 * hanging from a ledge.
 */
export interface PlayerBodyStance {
  /**
   * Moves the body for one step while holding on, or lets go.
   *
   * @param body Body.
   * @param input Keyboard input.
   * @param look Look state.
   * @param world Collision world.
   * @param deltaSeconds Step in seconds.
   * @returns True while it holds the body (the normal motion is skipped).
   */
  hold(
    body: PlayerBodyState,
    input: ManagerInput,
    look: PlayerLookState,
    world: PlayerCollisionWorld,
    deltaSeconds: number,
  ): boolean;
  /**
   * Looks for something to hold on to after a normal step (the step's move
   * intent and wall contact tell where the body is heading).
   *
   * @param body Body.
   * @param world Collision world.
   * @returns True when it took hold of the body.
   */
  seek(body: PlayerBodyState, world: PlayerCollisionWorld): boolean;
}
