import { EDITOR_STORAGE_KEY_PREFIX } from '@/settings/storage/clear_editor_storage.js';

/** Storage key of the headset render choices. */
export const VR_RENDER_SETTINGS_KEY = `${EDITOR_STORAGE_KEY_PREFIX}vr.render`;

/** How the headset renders: what standalone headsets trade for frame time. */
export interface VrRenderChoice {
  /**
   * Fixed foveation from 0 (off) to 1 (strongest): the lens edges render at
   * lower resolution, the cheapest GPU saving on a standalone headset.
   */
  foveation: number;
  /**
   * Eye buffer resolution as a share of the headset's recommended size (read
   * when a session starts).
   */
  framebufferScale: number;
  /** Display refresh rate to ask for in Hz, or null for the headset's own. */
  refreshRate: number | null;
}

/**
 * The Quest preset: strongest fixed foveation, the recommended eye buffer and
 * 72 Hz, the most frame time per frame for the editor's work.
 */
export const VR_RENDER_QUEST: Readonly<VrRenderChoice> = { foveation: 1, framebufferScale: 1, refreshRate: 72 };

/** The steps each Debug Menu button cycles through. */
export const VR_RENDER_FOVEATION_STEPS: readonly number[] = [0, 0.33, 0.66, 1];
export const VR_RENDER_SCALE_STEPS: readonly number[] = [0.8, 0.9, 1, 1.2];
export const VR_RENDER_REFRESH_STEPS: readonly (number | null)[] = [null, 72, 90, 120];

/**
 * Returns the step after a value in a cycle (the first one when the value is
 * not a step).
 *
 * @param steps Steps.
 * @param value Current value.
 * @returns Next step.
 */
export function vrRenderStepNext<T>(steps: readonly T[], value: T): T {
  const next = (steps.indexOf(value) + 1) % steps.length;
  return next < steps.length ? (steps[next] as T) : value;
}

/**
 * Picks the refresh rate to ask the headset for: the wanted one when offered,
 * else the nearest offered rate; nothing when no rate is wanted or the headset
 * offers none.
 *
 * @param supported Rates the session offers, if it says.
 * @param wanted Wanted rate, or null.
 * @returns Rate to request, or null.
 */
export function vrRenderRefreshPick(supported: ArrayLike<number> | undefined, wanted: number | null): number | null {
  if (wanted === null || !supported || supported.length === 0) return null;
  let best = supported[0] ?? wanted;
  for (let index = 1; index < supported.length; index++) {
    const rate = supported[index] ?? best;
    if (Math.abs(rate - wanted) < Math.abs(best - wanted)) best = rate;
  }
  return best;
}

/**
 * Headset render choices, remembered across sessions. Starts at the Quest
 * preset.
 */
export class VrRenderSettings {
  private choice: VrRenderChoice;
  private readonly listeners = new Set<() => void>();

  /**
   * Reads the remembered choices.
   *
   * @param storage Storage, or null to remember nothing.
   */
  constructor(private readonly storage: Storage | null = vrRenderStorage()) {
    this.choice = vrRenderChoiceParse(this.read());
  }

  /**
   * Returns the current choices.
   *
   * @returns Choices.
   */
  get(): Readonly<VrRenderChoice> {
    return this.choice;
  }

  /**
   * Changes some choices, remembers them and tells listeners.
   *
   * @param change Choices to change.
   */
  set(change: Partial<VrRenderChoice>): void {
    this.choice = { ...this.choice, ...change };
    this.write(JSON.stringify(this.choice));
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
   * Reads the stored choices.
   *
   * @returns Stored text, or null.
   */
  private read(): string | null {
    try {
      return this.storage?.getItem(VR_RENDER_SETTINGS_KEY) ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Stores the choices (private browsing may refuse; they then last the page).
   *
   * @param value Value.
   */
  private write(value: string): void {
    try {
      this.storage?.setItem(VR_RENDER_SETTINGS_KEY, value);
    } catch {
      return;
    }
  }
}

/**
 * Reads stored choices, falling back to the Quest preset for anything missing
 * or out of range.
 *
 * @param text Stored text, or null.
 * @returns Choices.
 */
export function vrRenderChoiceParse(text: string | null): VrRenderChoice {
  let stored: Partial<Record<keyof VrRenderChoice, unknown>> = {};
  try {
    stored = text ? (JSON.parse(text) as typeof stored) : {};
  } catch {
    stored = {};
  }
  const number = (value: unknown, min: number, max: number): number | null =>
    typeof value === 'number' && value >= min && value <= max ? value : null;
  return {
    foveation: number(stored.foveation, 0, 1) ?? VR_RENDER_QUEST.foveation,
    framebufferScale: number(stored.framebufferScale, 0.5, 2) ?? VR_RENDER_QUEST.framebufferScale,
    refreshRate:
      stored.refreshRate === null ? null : (number(stored.refreshRate, 30, 240) ?? VR_RENDER_QUEST.refreshRate),
  };
}

/**
 * Returns the browser storage when there is one.
 *
 * @returns Storage, or null.
 */
function vrRenderStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The editor's headset render choices. */
export const vrRenderSettings = new VrRenderSettings();

/**
 * Asks a headset session for the chosen refresh rate (or the nearest it
 * offers), when the browser can change it and it differs from the current one.
 *
 * @param session Session.
 * @param wanted Wanted rate, or null for the headset's own.
 */
export function vrRenderRefreshApply(session: XRSession, wanted: number | null): void {
  const rate = vrRenderRefreshPick(session.supportedFrameRates, wanted);
  if (rate === null || session.frameRate === rate || typeof session.updateTargetFrameRate !== 'function') return;
  session.updateTargetFrameRate(rate).catch(vrRenderIgnore);
}

/** Ignores a refused refresh rate (the headset keeps its own). */
function vrRenderIgnore(): void {
  return;
}
