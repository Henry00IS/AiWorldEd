import type * as THREE from 'three';

/** Most lines kept (about 50 seconds of one remote player at 60 frames). */
export const DEBUG_MENU_PRESENCE_TRACE_LINES = 3000;
/** A frame step of the drawn body above this many meters is marked. */
export const DEBUG_MENU_PRESENCE_TRACE_JUMP_METERS = 0.1;

/**
 * Opt-in log of what remote players' characters do, one line per received
 * packet and per drawn frame, to copy from the Debug Menu when one jumps. Costs
 * nothing while off.
 */
export class DebugMenuPresenceTrace {
  private enabled = false;
  private readonly lines: string[] = [];
  private readonly listeners = new Set<() => void>();

  /**
   * Turns recording on or off (turning it on starts a fresh log).
   *
   * @param enabled True to record.
   */
  setEnabled(enabled: boolean): void {
    if (enabled && !this.enabled) this.lines.length = 0;
    this.enabled = enabled;
    this.notify();
  }

  /**
   * Returns whether lines are recorded.
   *
   * @returns True while recording.
   */
  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Records a received packet.
   *
   * @param who Character name.
   * @param now Arrival time in milliseconds.
   * @param position Received feet.
   * @param flags Motion flags byte.
   * @param stance Received stance, or 'none'.
   */
  packet(who: string, now: number, position: THREE.Vector3, flags: number, stance: string): void {
    if (!this.enabled) return;
    this.push(
      `rx ${now.toFixed(1)} ${who} feet ${debugMenuPresenceTraceVector(position)} flags ${flags} stance ${stance}`,
    );
  }

  /**
   * Records a drawn frame of a character.
   *
   * @param who Character name.
   * @param now Frame time in milliseconds.
   * @param body Drawn body position.
   * @param step Distance the drawn body moved since its last frame.
   * @param state Stance, gear and animation state.
   */
  frame(who: string, now: number, body: THREE.Vector3, step: number, state: string): void {
    if (!this.enabled) return;
    const mark = step > DEBUG_MENU_PRESENCE_TRACE_JUMP_METERS ? ' JUMP' : '';
    this.push(
      `fr ${now.toFixed(1)} ${who} body ${debugMenuPresenceTraceVector(body)} step ${step.toFixed(3)} ${state}${mark}`,
    );
  }

  /**
   * Returns the log as text.
   *
   * @returns One line per entry.
   */
  text(): string {
    return this.lines.join('\n');
  }

  /**
   * Returns how many lines are kept.
   *
   * @returns Line count.
   */
  count(): number {
    return this.lines.length;
  }

  /** Forgets every line. */
  clear(): void {
    this.lines.length = 0;
    this.notify();
  }

  /**
   * Calls back when recording is switched or cleared.
   *
   * @param listener Callback.
   * @returns Unsubscribe.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Keeps a line, dropping the oldest past the limit.
   *
   * @param line Line.
   */
  private push(line: string): void {
    this.lines.push(line);
    if (this.lines.length > DEBUG_MENU_PRESENCE_TRACE_LINES) this.lines.shift();
  }

  /** Tells the listeners. */
  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}

/**
 * Formats a position with millimeters.
 *
 * @param vector Position.
 * @returns Text.
 */
function debugMenuPresenceTraceVector(vector: THREE.Vector3): string {
  return `${vector.x.toFixed(3)},${vector.y.toFixed(3)},${vector.z.toFixed(3)}`;
}

/** The shared trace the remote characters write to. */
export const debugMenuPresenceTrace = new DebugMenuPresenceTrace();
