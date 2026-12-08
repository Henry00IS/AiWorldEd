import type { PlayerBodyState } from '@/player/movement/player_body_state.js';
import { PlayerStanceControl } from '@/player/stance/player_stance_control.js';
import type { PlayerStanceKind } from '@/player/stance/player_stance_kind.js';
import { PlayerGravityControl } from './player_gravity_control.js';
import { PLAYER_GRAVITY_GEAR_DEFAULT, playerGravityGearNext, type PlayerGravityGear } from './player_gravity_gear.js';

/**
 * The gear on the player's feet and the holding on that comes with the body:
 * gravity boots, the wall climbing kit or nothing, and ledge grabbing always.
 */
export class PlayerGravityGearSet {
  private readonly gravity = new PlayerGravityControl();
  private readonly stance = new PlayerStanceControl();

  /**
   * Fits the gear to a body.
   *
   * @param body Body that wears it.
   */
  constructor(body: PlayerBodyState) {
    body.setGravity(this.gravity);
    body.setStance(this.stance);
    this.wear(PLAYER_GRAVITY_GEAR_DEFAULT);
  }

  /**
   * Returns the gear worn.
   *
   * @returns Gear.
   */
  getGear(): PlayerGravityGear {
    return this.gravity.getGear();
  }

  /**
   * Returns how the player holds on.
   *
   * @returns Stance.
   */
  getStance(): PlayerStanceKind {
    return this.stance.getKind();
  }

  /**
   * Returns the stance control (for the wall held, in poses).
   *
   * @returns Stance control.
   */
  getStanceControl(): PlayerStanceControl {
    return this.stance;
  }

  /**
   * Puts on the next gear: boots, then the climbing kit, then nothing.
   *
   * @returns Gear worn now.
   */
  cycle(): PlayerGravityGear {
    this.wear(playerGravityGearNext(this.getGear()));
    return this.getGear();
  }

  /** Takes the gear back off and lets go (entering play mode). */
  reset(): void {
    this.stance.letGo();
    this.wear(PLAYER_GRAVITY_GEAR_DEFAULT);
  }

  /**
   * Puts on a gear.
   *
   * @param gear Gear to wear.
   */
  private wear(gear: PlayerGravityGear): void {
    this.gravity.setGear(gear);
    this.stance.setCanClimb(gear === 'climb');
  }
}
