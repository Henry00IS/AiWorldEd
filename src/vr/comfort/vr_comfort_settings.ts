import { EDITOR_STORAGE_KEY_PREFIX } from '@/settings/storage/clear_editor_storage.js';

/** Storage key of the comfort vignette switch. */
export const VR_COMFORT_VIGNETTE_KEY = `${EDITOR_STORAGE_KEY_PREFIX}vr.comfortVignette`;

/** Storage key of the stick movement direction. */
export const VR_COMFORT_MOVE_DIRECTION_KEY = `${EDITOR_STORAGE_KEY_PREFIX}vr.moveDirection`;

/**
 * What the left stick's forward follows: where the head looks, or where the
 * left controller points (walk one way while looking another).
 */
export type VrMoveDirection = 'head' | 'hand';

/**
 * VR comfort choices, remembered across sessions: the vignette that narrows the
 * view during stick and grapple motion is off until the user turns it on, and
 * the stick walks where the head looks until the user picks the hand.
 */
export class VrComfortSettings {
  private isVignette: boolean;
  private moveDirection: VrMoveDirection;
  private readonly listeners = new Set<() => void>();

  /**
   * Reads the remembered choices.
   *
   * @param storage Storage, or null to remember nothing.
   */
  constructor(private readonly storage: Storage | null = vrComfortStorage()) {
    this.isVignette = this.read(VR_COMFORT_VIGNETTE_KEY) === 'on';
    this.moveDirection = this.read(VR_COMFORT_MOVE_DIRECTION_KEY) === 'hand' ? 'hand' : 'head';
  }

  /**
   * Tells what the stick's forward follows.
   *
   * @returns Head or hand.
   */
  getMoveDirection(): VrMoveDirection {
    return this.moveDirection;
  }

  /**
   * Picks what the stick's forward follows and remembers it.
   *
   * @param direction Head or hand.
   */
  moveDirectionSet(direction: VrMoveDirection): void {
    this.moveDirection = direction;
    this.write(VR_COMFORT_MOVE_DIRECTION_KEY, direction);
    this.listeners.forEach((listener) => listener());
  }

  /**
   * Tells whether the comfort vignette is on.
   *
   * @returns True when on.
   */
  isVignetteOn(): boolean {
    return this.isVignette;
  }

  /**
   * Turns the comfort vignette on or off and remembers it.
   *
   * @param isOn True to turn it on.
   */
  vignetteSet(isOn: boolean): void {
    this.isVignette = isOn;
    this.write(VR_COMFORT_VIGNETTE_KEY, isOn ? 'on' : 'off');
    this.listeners.forEach((listener) => listener());
  }

  /**
   * Hears changes.
   *
   * @param listener Called after a change.
   * @returns Stops listening.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Reads a stored choice.
   *
   * @param key Storage key.
   * @returns Stored value, or null.
   */
  private read(key: string): string | null {
    try {
      return this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Stores a choice (private browsing may refuse; the choice then lasts the
   * session).
   *
   * @param key Storage key.
   * @param value Value.
   */
  private write(key: string, value: string): void {
    try {
      this.storage?.setItem(key, value);
    } catch {
      return;
    }
  }
}

/**
 * Returns the browser storage when there is one.
 *
 * @returns Storage, or null.
 */
function vrComfortStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The editor's VR comfort choices. */
export const vrComfortSettings = new VrComfortSettings();
