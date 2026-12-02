import type { KeyboardShortcutAction } from '@/settings/store/settings_types.js';
import type { VrHandSlot } from '@/vr/input/vr_hand_slot.js';
import { VR_HAPTIC_PRESS, VR_HAPTIC_TICK, vrHapticPulse } from '@/vr/input/vr_haptics.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';

/** Right stick pull back that undoes (stick travel, 0 to 1). */
export const VR_EDIT_STICK_ENGAGE = 0.7;

/** Stick travel below which the next pull back counts again. */
export const VR_EDIT_STICK_REARM = 0.35;

/** Sideways travel above which a pull back is a snap turn, not an undo. */
export const VR_EDIT_STICK_SIDE_MAX = 0.5;

/** What the stick edits need from the editor. */
export interface VrEditStickHost {
  /** Runs a keyboard shortcut as if pressed; true when it did something. */
  shortcutRun: (action: KeyboardShortcutAction) => boolean;
}

/**
 * Undo and redo without the workbench: pull the right stick back to undo (it
 * pushes forward to teleport and sideways to turn, so back was free), click it
 * in to redo. Both buzz the controller: a firm press when the editor took it, a
 * light tick when there was nothing to undo or redo.
 */
export class VrEditStickFeature implements VrFeature {
  private isArmed = true;

  /** @param host Editor. */
  constructor(private readonly host: VrEditStickHost) {}

  /**
   * Reads the right stick.
   *
   * @param context Frame context.
   */
  update(context: VrFrameContext): void {
    const right = context.slots.main();
    if (!right.isConnected() || !right.isController()) return;
    const values = right.input.values;
    if (this.isPulledBack(values.stickX, values.stickY)) this.run(right, 'undo');
    if (right.input.wasPressed('stick')) this.run(right, 'redo');
  }

  /**
   * Tells whether the stick was just pulled back (once per pull).
   *
   * @param stickX Sideways travel.
   * @param stickY Forward travel.
   * @returns True on the frame of the pull.
   */
  private isPulledBack(stickX: number, stickY: number): boolean {
    if (Math.hypot(stickX, stickY) < VR_EDIT_STICK_REARM) {
      this.isArmed = true;
      return false;
    }
    if (!this.isArmed || -stickY < VR_EDIT_STICK_ENGAGE || Math.abs(stickX) > VR_EDIT_STICK_SIDE_MAX) return false;
    this.isArmed = false;
    return true;
  }

  /**
   * Runs an edit and buzzes the hand.
   *
   * @param slot Controller.
   * @param action Shortcut.
   */
  private run(slot: VrHandSlot, action: KeyboardShortcutAction): void {
    vrHapticPulse(slot, this.host.shortcutRun(action) ? VR_HAPTIC_PRESS : VR_HAPTIC_TICK);
  }

  /** Nothing to release. */
  dispose(): void {}
}
