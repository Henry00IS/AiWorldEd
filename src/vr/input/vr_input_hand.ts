import {
  VR_INPUT_ANALOG_PRESS,
  VR_INPUT_ANALOG_RELEASE,
  VR_INPUT_GAMEPAD_PRIMARY,
  VR_INPUT_GAMEPAD_SECONDARY,
  VR_INPUT_GAMEPAD_SQUEEZE,
  VR_INPUT_GAMEPAD_STICK_PRESS,
  VR_INPUT_GAMEPAD_STICK_X,
  VR_INPUT_GAMEPAD_STICK_Y,
  VR_INPUT_GAMEPAD_TOUCHPAD,
  VR_INPUT_GAMEPAD_TOUCHPAD_X,
  VR_INPUT_GAMEPAD_TOUCHPAD_Y,
  VR_INPUT_GAMEPAD_TRIGGER,
  VR_INPUT_GRIP_FORCE_PRESS,
  VR_INPUT_GRIP_FORCE_RELEASE,
  VR_INPUT_TOUCHPAD_PRESS,
  VR_INPUT_TOUCHPAD_RELEASE,
} from './vr_input_gamepad_layout.js';

/**
 * Digital buttons of one VR hand. "gripPrimary" is A or X pressed while the
 * grip is held (the toy button); A or X then does not count as "primary".
 */
export type VrInputButton = 'trigger' | 'squeeze' | 'stick' | 'primary' | 'secondary' | 'touchpad' | 'gripPrimary';

/** Raw analog and digital values of one VR hand for one frame. */
export interface VrInputValues {
  /** Trigger pull, 0 to 1. */
  trigger: number;
  /** Finger resting on the trigger. */
  triggerTouched: boolean;
  /**
   * The browser reports the trigger pressed (its click), which counts even when
   * the value has not reached the press level.
   */
  triggerPressed: boolean;
  /** Grip squeeze, 0 to 1 (grip force on Index Knuckles). */
  squeeze: number;
  /** Thumbstick right, -1 to 1. */
  stickX: number;
  /** Thumbstick forward (pushed away from the player), -1 to 1. */
  stickY: number;
  /** Thumbstick clicked. */
  stickPressed: boolean;
  /** A or X. */
  primaryPressed: boolean;
  /** B or Y. */
  secondaryPressed: boolean;
  /** Touchpad press, 0 to 1 (force on Index Knuckles). */
  touchpad: number;
  /** Touchpad right, -1 to 1. */
  touchpadX: number;
  /** Touchpad forward, -1 to 1. */
  touchpadY: number;
  /** True when the controller has no B or Y, so a touchpad press stands in. */
  isSecondaryOnTouchpad: boolean;
  /** Thumb resting on a button or the stick (curls the thumb of the hand model). */
  thumbTouching: boolean;
}

/** Press and release levels of an analog button. */
export interface VrInputThresholds {
  /** Level that presses. */
  readonly press: number;
  /** Level below which a pressed button lets go. */
  readonly release: number;
}

/** Thresholds of an ordinary trigger or grip. */
export const VR_INPUT_ANALOG: VrInputThresholds = { press: VR_INPUT_ANALOG_PRESS, release: VR_INPUT_ANALOG_RELEASE };

/** Thresholds of a force-sensing grip (Index Knuckles). */
export const VR_INPUT_GRIP_FORCE: VrInputThresholds = {
  press: VR_INPUT_GRIP_FORCE_PRESS,
  release: VR_INPUT_GRIP_FORCE_RELEASE,
};

/** Thresholds of a touchpad press. */
const VR_INPUT_TOUCHPAD: VrInputThresholds = { press: VR_INPUT_TOUCHPAD_PRESS, release: VR_INPUT_TOUCHPAD_RELEASE };

/**
 * Returns values with nothing pressed.
 *
 * @returns Idle values.
 */
export function vrInputValuesIdle(): VrInputValues {
  return {
    trigger: 0,
    triggerTouched: false,
    triggerPressed: false,
    squeeze: 0,
    stickX: 0,
    stickY: 0,
    stickPressed: false,
    primaryPressed: false,
    secondaryPressed: false,
    touchpad: 0,
    touchpadX: 0,
    touchpadY: 0,
    isSecondaryOnTouchpad: false,
    thumbTouching: false,
  };
}

/**
 * Reads an analog button.
 *
 * @param gamepad Gamepad.
 * @param slot Button index.
 * @returns Value, 0 when missing.
 */
function vrInputButtonValue(gamepad: Gamepad, slot: number): number {
  return gamepad.buttons[slot]?.value ?? 0;
}

/**
 * Reads a digital button.
 *
 * @param gamepad Gamepad.
 * @param slot Button index.
 * @param touchedCounts Whether a touch counts too.
 * @returns True when down.
 */
function vrInputButtonDown(gamepad: Gamepad, slot: number, touchedCounts = false): boolean {
  const button = gamepad.buttons[slot];
  if (!button) return false;
  return button.pressed || (touchedCounts && button.touched);
}

/**
 * Reads a WebXR "xr-standard" gamepad into values.
 *
 * @param gamepad Gamepad.
 * @param target Values to write.
 * @returns The target.
 */
export function vrInputValuesFromGamepad(gamepad: Gamepad, target: VrInputValues): VrInputValues {
  target.trigger = vrInputButtonValue(gamepad, VR_INPUT_GAMEPAD_TRIGGER);
  target.triggerPressed = gamepad.buttons[VR_INPUT_GAMEPAD_TRIGGER]?.pressed ?? false;
  target.triggerTouched = gamepad.buttons[VR_INPUT_GAMEPAD_TRIGGER]?.touched ?? false;
  target.squeeze = vrInputButtonValue(gamepad, VR_INPUT_GAMEPAD_SQUEEZE);
  target.stickX = gamepad.axes[VR_INPUT_GAMEPAD_STICK_X] ?? 0;
  target.stickY = -(gamepad.axes[VR_INPUT_GAMEPAD_STICK_Y] ?? 0);
  target.stickPressed = vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_STICK_PRESS);
  target.primaryPressed = vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_PRIMARY);
  target.secondaryPressed = vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_SECONDARY);
  vrInputTouchpadRead(gamepad, target);
  target.thumbTouching =
    vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_STICK_PRESS, true) ||
    vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_PRIMARY, true) ||
    vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_SECONDARY, true);
  return target;
}

/**
 * Reads the touchpad, and whether it stands in for a missing B or Y.
 *
 * @param gamepad Gamepad.
 * @param target Values to write.
 */
function vrInputTouchpadRead(gamepad: Gamepad, target: VrInputValues): void {
  const pad = gamepad.buttons[VR_INPUT_GAMEPAD_TOUCHPAD];
  target.touchpad = pad ? Math.max(pad.value, pad.pressed ? 1 : 0) : 0;
  const hasPadAxes = gamepad.axes.length > VR_INPUT_GAMEPAD_STICK_Y;
  target.touchpadX = hasPadAxes ? (gamepad.axes[VR_INPUT_GAMEPAD_TOUCHPAD_X] ?? 0) : 0;
  target.touchpadY = hasPadAxes ? -(gamepad.axes[VR_INPUT_GAMEPAD_TOUCHPAD_Y] ?? 0) : 0;
  target.isSecondaryOnTouchpad = pad !== undefined && gamepad.buttons.length <= VR_INPUT_GAMEPAD_SECONDARY;
}

/**
 * One hand's buttons with their press and release edges, read once per frame.
 * Analog buttons use a press and a lower release level, so a value hovering
 * around one level does not chatter.
 */
export class VrInputHand {
  readonly values: VrInputValues = vrInputValuesIdle();
  private readonly down = new Set<VrInputButton>();
  private readonly wasDown = new Set<VrInputButton>();
  private grip: VrInputThresholds = VR_INPUT_ANALOG;

  /**
   * Sets how hard the grip must be squeezed (force-sensing grips need less).
   *
   * @param thresholds Press and release levels.
   */
  gripThresholdsSet(thresholds: VrInputThresholds): void {
    this.grip = thresholds;
  }

  /**
   * Returns the grip's press and release levels.
   *
   * @returns Thresholds.
   */
  getGripThresholds(): VrInputThresholds {
    return this.grip;
  }

  /**
   * Reads this frame's values.
   *
   * @param values Raw values.
   */
  sample(values: VrInputValues): void {
    Object.assign(this.values, values);
    this.wasDown.clear();
    this.down.forEach((button) => this.wasDown.add(button));
    this.analogSample('trigger', values.triggerPressed ? 1 : values.trigger, VR_INPUT_ANALOG);
    this.analogSample('squeeze', values.squeeze, this.grip);
    this.analogSample('touchpad', values.touchpad, VR_INPUT_TOUCHPAD);
    this.digitalSample('stick', values.stickPressed);
    this.primarySample(values.primaryPressed);
    const isPadSecondary = values.isSecondaryOnTouchpad && this.down.has('touchpad');
    this.digitalSample('secondary', values.secondaryPressed || isPadSecondary);
  }

  /** Lets go of every button (the hand was lost). */
  reset(): void {
    this.sample(vrInputValuesIdle());
  }

  /**
   * Tells whether a button is held.
   *
   * @param button Button.
   * @returns True while held.
   */
  isHeld(button: VrInputButton): boolean {
    return this.down.has(button);
  }

  /**
   * Tells whether a button went down this frame.
   *
   * @param button Button.
   * @returns True on the press.
   */
  wasPressed(button: VrInputButton): boolean {
    return this.down.has(button) && !this.wasDown.has(button);
  }

  /**
   * Tells whether a button came up this frame.
   *
   * @param button Button.
   * @returns True on the release.
   */
  wasReleased(button: VrInputButton): boolean {
    return !this.down.has(button) && this.wasDown.has(button);
  }

  /**
   * Splits A or X into the toy button (pressed while gripping) and the plain
   * button; a press keeps its meaning until released.
   *
   * @param pressed A or X is down.
   */
  private primarySample(pressed: boolean): void {
    const isChord =
      pressed && (this.down.has('gripPrimary') || (!this.down.has('primary') && this.down.has('squeeze')));
    this.digitalSample('gripPrimary', isChord);
    this.digitalSample('primary', pressed && !isChord);
  }

  /**
   * Samples an analog button.
   *
   * @param button Button.
   * @param value Value.
   * @param thresholds Press and release levels.
   */
  private analogSample(button: VrInputButton, value: number, thresholds: VrInputThresholds): void {
    const threshold = this.down.has(button) ? thresholds.release : thresholds.press;
    this.digitalSample(button, value >= threshold);
  }

  /**
   * Samples a digital button.
   *
   * @param button Button.
   * @param pressed True when down.
   */
  private digitalSample(button: VrInputButton, pressed: boolean): void {
    if (pressed) this.down.add(button);
    else this.down.delete(button);
  }
}
