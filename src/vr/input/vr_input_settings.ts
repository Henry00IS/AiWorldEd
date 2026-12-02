import { EDITOR_STORAGE_KEY_PREFIX } from '@/settings/storage/clear_editor_storage.js';
import type { VrHandedness } from './vr_hand_slot.js';

/** Storage key of the dominant hand. */
export const VR_INPUT_DOMINANT_KEY = `${EDITOR_STORAGE_KEY_PREFIX}vr.dominantHand`;

/** Storage key of the finger-gesture switch for controllers. */
export const VR_INPUT_CONTROLLER_GESTURES_KEY = `${EDITOR_STORAGE_KEY_PREFIX}vr.controllerGestures`;

/** Storage key of how the grip holds the toolgun. */
export const VR_INPUT_TOOLGUN_GRIP_KEY = `${EDITOR_STORAGE_KEY_PREFIX}vr.toolgunGrip`;

/**
 * How the grip holds the toolgun: toggle (a squeeze takes it, it stays in the
 * hand after letting go, the next squeeze puts it back) or hold (it stays only
 * while the grip is held).
 */
export type VrToolgunGrip = 'toggle' | 'hold';

/**
 * How the controllers are used: which hand is dominant (it holds the laser, the
 * toolgun, teleport and turn; the other hand walks, jumps and grapples), and
 * whether finger gestures (pinch, fist) also act on controllers that track
 * fingers, such as Valve Index Knuckles. Off by default: there every action
 * comes from buttons, and finger tracking only moves the drawn hand. Also
 * whether the toolgun stays in the hand after the grip opens (toggle, the
 * default) or only while it is held.
 */
export class VrInputSettings {
  private dominant: VrHandedness;
  private isGestures: boolean;
  private toolgunGrip: VrToolgunGrip;
  private readonly listeners = new Set<() => void>();

  /**
   * Reads the stored choices.
   *
   * @param storage Where the choices are kept, or null.
   */
  constructor(private readonly storage: Storage | null = vrInputStorage()) {
    this.dominant = this.read(VR_INPUT_DOMINANT_KEY) === 'left' ? 'left' : 'right';
    this.isGestures = this.read(VR_INPUT_CONTROLLER_GESTURES_KEY) === 'on';
    this.toolgunGrip = this.read(VR_INPUT_TOOLGUN_GRIP_KEY) === 'hold' ? 'hold' : 'toggle';
  }

  /**
   * Returns how the grip holds the toolgun.
   *
   * @returns Toggle or hold.
   */
  getToolgunGrip(): VrToolgunGrip {
    return this.toolgunGrip;
  }

  /**
   * Sets how the grip holds the toolgun.
   *
   * @param grip Toggle or hold.
   */
  toolgunGripSet(grip: VrToolgunGrip): void {
    this.toolgunGrip = grip;
    this.write(VR_INPUT_TOOLGUN_GRIP_KEY, grip);
  }

  /**
   * Returns the dominant hand.
   *
   * @returns Left or right.
   */
  getDominant(): VrHandedness {
    return this.dominant;
  }

  /**
   * Sets the dominant hand.
   *
   * @param hand Left or right.
   */
  dominantSet(hand: VrHandedness): void {
    this.dominant = hand;
    this.write(VR_INPUT_DOMINANT_KEY, hand);
  }

  /**
   * Tells whether finger gestures also act on controllers.
   *
   * @returns True when switched on.
   */
  isControllerGesturesOn(): boolean {
    return this.isGestures;
  }

  /**
   * Switches finger gestures on controllers on or off.
   *
   * @param isOn True to let pinch and fist act on controllers too.
   */
  controllerGesturesSet(isOn: boolean): void {
    this.isGestures = isOn;
    this.write(VR_INPUT_CONTROLLER_GESTURES_KEY, isOn ? 'on' : 'off');
  }

  /**
   * Listens for changes.
   *
   * @param listener Called after a change.
   * @returns Stops listening.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Reads a stored value.
   *
   * @param key Storage key.
   * @returns Value, or null.
   */
  private read(key: string): string | null {
    try {
      return this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Stores a value and tells the listeners.
   *
   * @param key Storage key.
   * @param value Value.
   */
  private write(key: string, value: string): void {
    try {
      this.storage?.setItem(key, value);
    } catch {
      this.listeners.forEach((listener) => listener());
      return;
    }
    this.listeners.forEach((listener) => listener());
  }
}

/**
 * Returns the page's local storage when it can be used.
 *
 * @returns Storage, or null.
 */
function vrInputStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The editor's VR input choices. */
export const vrInputSettings = new VrInputSettings();
