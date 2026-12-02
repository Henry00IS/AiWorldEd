import type { VrHandSlot } from './vr_hand_slot.js';

/** Haptic pulse strengths and lengths used across VR. */
export const VR_HAPTIC_TICK = { intensity: 0.25, milliseconds: 12 } as const;
export const VR_HAPTIC_PRESS = { intensity: 0.5, milliseconds: 25 } as const;
export const VR_HAPTIC_THUMP = { intensity: 0.85, milliseconds: 45 } as const;
/** The laser coming onto a widget. */
export const VR_HAPTIC_HOVER = { intensity: 0.1, milliseconds: 6 } as const;
/** A dragged widget clicking onto the next snap step. */
export const VR_HAPTIC_SNAP = { intensity: 0.3, milliseconds: 8 } as const;
/** Letting go of a widget drag (the change is committed). */
export const VR_HAPTIC_COMMIT = { intensity: 0.45, milliseconds: 20 } as const;

/**
 * Swallows a failed pulse (one shared handler, so pulsing allocates no
 * closure).
 *
 * @returns False.
 */
function vrHapticIgnore(): boolean {
  return false;
}

/** A haptic pulse. */
export interface VrHapticPulse {
  intensity: number;
  milliseconds: number;
}

/** The part of a gamepad haptic actuator the pulse uses. */
interface VrHapticActuator {
  pulse?: (intensity: number, milliseconds: number) => Promise<boolean>;
}

/**
 * Buzzes a controller (no-op for tracked hands and controllers without
 * haptics).
 *
 * @param slot Hand slot.
 * @param pulse Strength and length.
 */
export function vrHapticPulse(slot: VrHandSlot, pulse: VrHapticPulse): void {
  const gamepad = slot.source?.gamepad as (Gamepad & { hapticActuators?: readonly VrHapticActuator[] }) | undefined;
  const actuator = gamepad?.hapticActuators?.[0];
  if (!actuator?.pulse) return;
  void actuator.pulse(pulse.intensity, pulse.milliseconds).catch(vrHapticIgnore);
}
