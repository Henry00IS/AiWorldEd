/** Most lines the raw input log keeps (oldest dropped first). */
export const VR_RAW_INPUT_LOG_LIMIT = 400;

/** Change of an analog button value that is logged. */
export const VR_RAW_INPUT_VALUE_STEP = 0.1;

/** Change of a stick or touchpad axis that is logged. */
export const VR_RAW_INPUT_AXIS_STEP = 0.25;

/** One gamepad's raw state as last logged. */
interface VrRawInputSnapshot {
  values: number[];
  pressed: boolean[];
  touched: boolean[];
  axes: number[];
  isBlurred: boolean;
}

/** What each xr-standard button does on the dominant hand. */
const VR_RAW_INPUT_DOMINANT_BUTTONS = [
  'laser click / toolgun fire',
  'grab (toolgun, toys, bench handles)',
  'touchpad (pressed firmly: workbench, as B)',
  'redo',
  'laser right click (grip + A: toy button)',
  'workbench',
];

/** What each xr-standard button does on the off hand. */
const VR_RAW_INPUT_OFF_BUTTONS = [
  'grapple',
  'grab (toys, bench handles)',
  'touchpad (pressed firmly: keyboard, as Y)',
  'run',
  'jump (grip + X: toy button)',
  'keyboard',
];

/**
 * Names what a raw gamepad input is routed to.
 *
 * @param kind Button or axis.
 * @param index Index in the gamepad's buttons or axes.
 * @param isDominant Whether the hand is the dominant one.
 * @returns Action name.
 */
export function vrRawInputRoute(kind: 'button' | 'axis', index: number, isDominant: boolean): string {
  if (kind === 'axis') {
    if (index < 2) return 'touchpad position (no action)';
    return isDominant ? 'stick: turn, teleport (forward), undo (back)' : 'stick: walk';
  }
  const names = isDominant ? VR_RAW_INPUT_DOMINANT_BUTTONS : VR_RAW_INPUT_OFF_BUTTONS;
  return names[index] ?? 'no action';
}

/**
 * Takes a snapshot of a gamepad.
 *
 * @param gamepad Gamepad.
 * @param isBlurred Whether input is blocked.
 * @returns Snapshot.
 */
function vrRawInputSnapshot(gamepad: Gamepad, isBlurred: boolean): VrRawInputSnapshot {
  return {
    values: gamepad.buttons.map((button) => button.value),
    pressed: gamepad.buttons.map((button) => button.pressed),
    touched: gamepad.buttons.map((button) => button.touched),
    axes: [...gamepad.axes],
    isBlurred,
  };
}

/**
 * Records what the controllers really report, frame by frame, as changes: each
 * button's value, pressed and touched, each axis, and what the editor routes it
 * to. Off until switched on (Debug Menu > VR > Raw Input Log), so a test on
 * real hardware shows exactly where presses go; copied like the breadcrumbs.
 */
export class VrRawInputLog {
  private isOn = false;
  private lines: string[] = [];
  private startedAt = 0;
  private readonly last = new Map<string, VrRawInputSnapshot>();
  private readonly listeners = new Set<() => void>();

  /**
   * Creates a log.
   *
   * @param now Clock in milliseconds.
   */
  constructor(private readonly now: () => number = () => performance.now()) {}

  /**
   * Starts (clearing the old lines) or stops recording.
   *
   * @param isOn True to record.
   */
  recordingSet(isOn: boolean): void {
    this.isOn = isOn;
    if (isOn) {
      this.lines = [];
      this.last.clear();
      this.startedAt = this.now();
    }
    this.listeners.forEach((listener) => listener());
  }

  /**
   * Tells whether it records.
   *
   * @returns True while recording.
   */
  isRecording(): boolean {
    return this.isOn;
  }

  /**
   * Returns the lines, oldest first.
   *
   * @returns Lines.
   */
  read(): readonly string[] {
    return this.lines;
  }

  /**
   * Listens for start and stop.
   *
   * @param listener Called after a change.
   * @returns Stops listening.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Logs what changed on one hand's gamepad since its last logged state.
   *
   * @param handedness Hand.
   * @param isDominant Whether it is the dominant hand.
   * @param gamepad Gamepad.
   * @param isBlurred Whether the session blocks input now.
   */
  record(handedness: string, isDominant: boolean, gamepad: Gamepad, isBlurred: boolean): void {
    if (!this.isOn) return;
    const next = vrRawInputSnapshot(gamepad, isBlurred);
    const before = this.last.get(handedness);
    this.last.set(handedness, next);
    if (!before) return this.add(`${handedness}: ${gamepad.buttons.length} buttons, ${gamepad.axes.length} axes`);
    if (before.isBlurred !== isBlurred)
      this.add(`${handedness}: input ${isBlurred ? 'blocked (session not focused)' : 'back'}`);
    this.buttonsCompare(handedness, isDominant, before, next);
    this.axesCompare(handedness, isDominant, before, next);
  }

  /**
   * Logs the buttons whose value moved a step or whose pressed or touched
   * flipped (keeping the old value for small drifts).
   *
   * @param handedness Hand.
   * @param isDominant Whether it is the dominant hand.
   * @param before Last logged state (updated where unlogged).
   * @param next This frame's state.
   */
  private buttonsCompare(
    handedness: string,
    isDominant: boolean,
    before: VrRawInputSnapshot,
    next: VrRawInputSnapshot,
  ): void {
    next.values.forEach((value, index) => {
      const old = before.values[index] ?? 0;
      const isFlip = before.pressed[index] !== next.pressed[index] || before.touched[index] !== next.touched[index];
      if (!isFlip && Math.abs(value - old) < VR_RAW_INPUT_VALUE_STEP) return void (next.values[index] = old);
      const flags = `${next.pressed[index] ? 'pressed' : 'up'}${next.touched[index] ? ' touched' : ''}`;
      const route = vrRawInputRoute('button', index, isDominant);
      this.add(`${handedness} button ${index} value ${value.toFixed(2)} ${flags} -> ${route}`);
    });
  }

  /**
   * Logs the axes that moved a step (keeping the old value for small drifts).
   *
   * @param handedness Hand.
   * @param isDominant Whether it is the dominant hand.
   * @param before Last logged state.
   * @param next This frame's state (updated where unlogged).
   */
  private axesCompare(
    handedness: string,
    isDominant: boolean,
    before: VrRawInputSnapshot,
    next: VrRawInputSnapshot,
  ): void {
    next.axes.forEach((value, index) => {
      const old = before.axes[index] ?? 0;
      if (Math.abs(value - old) < VR_RAW_INPUT_AXIS_STEP) return void (next.axes[index] = old);
      this.add(`${handedness} axis ${index} ${value.toFixed(2)} -> ${vrRawInputRoute('axis', index, isDominant)}`);
    });
  }

  /**
   * Adds a line stamped with the time since recording began.
   *
   * @param line Text.
   */
  add(line: string): void {
    if (!this.isOn) return;
    this.lines.push(`+${Math.round(this.now() - this.startedAt)} ms ${line}`);
    if (this.lines.length > VR_RAW_INPUT_LOG_LIMIT) this.lines.splice(0, this.lines.length - VR_RAW_INPUT_LOG_LIMIT);
  }
}

/** The editor's raw VR input log. */
export const vrRawInputLog = new VrRawInputLog();
