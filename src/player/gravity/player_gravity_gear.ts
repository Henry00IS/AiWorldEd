/**
 * What the player wears on the feet: gravity boots (walk on any surface), the
 * wall climbing kit (climb steep walls) or nothing.
 */
export type PlayerGravityGear = 'boots' | 'climb' | 'none';

/** Gear worn when play mode starts. */
export const PLAYER_GRAVITY_GEAR_DEFAULT: PlayerGravityGear = 'boots';

/** Order the gear key steps through (index = byte sent to other players). */
export const PLAYER_GRAVITY_GEAR_ORDER: readonly PlayerGravityGear[] = ['boots', 'climb', 'none'];

/** Names of the gear shown to the player. */
export const PLAYER_GRAVITY_GEAR_LABELS: Readonly<Record<PlayerGravityGear, string>> = {
  boots: 'Gravity Boots',
  climb: 'Wall Climbing Kit',
  none: 'No Gear',
};

/**
 * Returns the gear after one press of the gear key: boots, then the climbing
 * kit, then nothing, then the boots again.
 *
 * @param gear Gear worn now.
 * @returns Gear worn after the press.
 */
export function playerGravityGearNext(gear: PlayerGravityGear): PlayerGravityGear {
  const index = PLAYER_GRAVITY_GEAR_ORDER.indexOf(gear);
  return PLAYER_GRAVITY_GEAR_ORDER[(index + 1) % PLAYER_GRAVITY_GEAR_ORDER.length] ?? PLAYER_GRAVITY_GEAR_DEFAULT;
}
