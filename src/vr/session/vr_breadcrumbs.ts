import { EDITOR_STORAGE_KEY_PREFIX } from '@/settings/storage/clear_editor_storage.js';

/** Storage key of the VR start-up trail (survives a hung or reloaded page). */
export const VR_BREADCRUMBS_KEY = `${EDITOR_STORAGE_KEY_PREFIX}vr.breadcrumbs`;

/** Most steps kept for one session start. */
export const VR_BREADCRUMBS_LIMIT = 40;

/** Prefix of the console lines the trail also writes. */
export const VR_BREADCRUMBS_CONSOLE_PREFIX = '[AiWorldEd VR]';

/**
 * A short trail of the steps a VR start reached ("session granted", "first
 * headset frame"...), kept in localStorage and written to the console, so the
 * last step reached can still be read when the headset hangs.
 */
export class VrBreadcrumbs {
  private steps: string[] = [];
  private startedAt: number | null = null;

  /**
   * Creates a trail.
   *
   * @param storage Where the trail is kept, or null for memory only.
   * @param now Clock in milliseconds.
   * @param log Console writer.
   */
  constructor(
    private readonly storage: Storage | null = vrBreadcrumbsStorage(),
    private readonly now: () => number = () => Date.now(),
    private readonly log: (line: string) => void = (line) => console.info(line),
  ) {}

  /**
   * Starts a new trail for a session start.
   *
   * @param step First step.
   */
  begin(step: string): void {
    const startedAt = this.now();
    this.startedAt = startedAt;
    this.steps = [`${new Date(startedAt).toISOString()} ${step}`];
    this.save();
    this.log(`${VR_BREADCRUMBS_CONSOLE_PREFIX} ${step}`);
  }

  /**
   * Adds a step, stamped with the milliseconds since the trail began (or since
   * the first step, when none began it).
   *
   * @param step Step reached.
   */
  add(step: string): void {
    const startedAt = this.startedAt ?? this.now();
    this.startedAt = startedAt;
    const line = `+${Math.round(this.now() - startedAt)} ms ${step}`;
    this.steps.push(line);
    if (this.steps.length > VR_BREADCRUMBS_LIMIT) this.steps.splice(1, this.steps.length - VR_BREADCRUMBS_LIMIT);
    this.save();
    this.log(`${VR_BREADCRUMBS_CONSOLE_PREFIX} ${line}`);
  }

  /**
   * Returns the trail, oldest first.
   *
   * @returns Steps.
   */
  read(): readonly string[] {
    return this.steps.length > 0 ? this.steps : vrBreadcrumbsParse(this.readStored());
  }

  /**
   * Returns the last step reached.
   *
   * @returns Step, or null without a trail.
   */
  last(): string | null {
    return this.read().at(-1) ?? null;
  }

  /** Writes the trail to storage (quietly skipped when storage fails). */
  private save(): void {
    try {
      this.storage?.setItem(VR_BREADCRUMBS_KEY, JSON.stringify(this.steps));
    } catch {
      return;
    }
  }

  /**
   * Reads the stored trail text.
   *
   * @returns Text, or null.
   */
  private readStored(): string | null {
    try {
      return this.storage?.getItem(VR_BREADCRUMBS_KEY) ?? null;
    } catch {
      return null;
    }
  }
}

/**
 * Parses a stored trail.
 *
 * @param text Stored text.
 * @returns Steps (empty when missing or broken).
 */
export function vrBreadcrumbsParse(text: string | null): string[] {
  try {
    const value: unknown = text ? JSON.parse(text) : [];
    return Array.isArray(value) ? value.filter((step): step is string => typeof step === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Returns the page's localStorage, or null where it is blocked.
 *
 * @returns Storage.
 */
function vrBreadcrumbsStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The editor's VR start-up trail. */
export const vrBreadcrumbs = new VrBreadcrumbs();
