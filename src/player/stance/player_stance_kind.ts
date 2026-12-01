/**
 * How the player holds on: not at all, hanging from a ledge, pulling up onto
 * one, or climbing a wall with the climbing kit.
 */
export type PlayerStanceKind = 'none' | 'hang' | 'pull' | 'climb';

/** Stance kinds in their wire order (index = byte sent to other players). */
export const PLAYER_STANCE_KINDS: readonly PlayerStanceKind[] = ['none', 'hang', 'pull', 'climb'];
