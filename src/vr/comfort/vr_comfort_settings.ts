import { EDITOR_STORAGE_KEY_PREFIX } from '@/settings/storage/clear_editor_storage.js';

/** Storage key of the comfort vignette switch. */
export const VR_COMFORT_VIGNETTE_KEY = `${EDITOR_STORAGE_KEY_PREFIX}vr.comfortVignette`;

/**
 * VR comfort choices, remembered across sessions: the vignette that narrows the
 * view during stick and grapple motion is off until the user turns it on.
 */
export class VrComfortSettings {
  private isVignette: boolean;
  private readonly listeners = new Set<() => void>();

  /**
   * Reads the remembered choices.
   *
   * @param storage Storage, or null to remember nothing.
   */
  constructor(private readonly storage: Storage | null = vrComfortStorage()) {
    this.isVignette = this.read() === 'on';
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
    this.write(isOn ? 'on' : 'off');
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
   * Reads the stored switch.
   *
   * @returns Stored value, or null.
   */
  private read(): string | null {
    try {
      return this.storage?.getItem(VR_COMFORT_VIGNETTE_KEY) ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Stores the switch (private browsing may refuse; the choice then lasts the
   * session).
   *
   * @param value Value.
   */
  private write(value: string): void {
    try {
      this.storage?.setItem(VR_COMFORT_VIGNETTE_KEY, value);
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
