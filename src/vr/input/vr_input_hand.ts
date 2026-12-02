import {
  VR_INPUT_ANALOG_PRESS,
  VR_INPUT_ANALOG_RELEASE,
  VR_INPUT_GAMEPAD_PRIMARY,
  VR_INPUT_GAMEPAD_SECONDARY,
  VR_INPUT_GAMEPAD_SQUEEZE,
  VR_INPUT_GAMEPAD_STICK_PRESS,
  VR_INPUT_GAMEPAD_STICK_X,
  VR_INPUT_GAMEPAD_STICK_Y,
  VR_INPUT_GAMEPAD_TRIGGER,
} from './vr_input_gamepad_layout.js';

/** Digital buttons of one VR hand. */
export type VrInputButton = 'trigger' | 'squeeze' | 'stick' | 'primary' | 'secondary';

/** Raw analog and digital values of one VR hand for one frame. */
export interface VrInputValues {
  /** Trigger pull, 0 to 1. */
  trigger: number;
  /** Grip squeeze, 0 to 1. */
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
  /** Thumb resting on a button or the stick (curls the thumb of the hand model). */
  thumbTouching: boolean;
}

/**
 * Creates values for an idle hand.
 *
 * @returns Values with nothing pressed.
 */
export function vrInputValuesIdle(): VrInputValues {
  return {
    trigger: 0,
    squeeze: 0,
    stickX: 0,
    stickY: 0,
    stickPressed: false,
    primaryPressed: false,
    secondaryPressed: false,
    thumbTouching: false,
  };
}

/**
 * Reads a button's analog value from a gamepad.
 *
 * @param gamepad Gamepad.
 * @param slot Button slot.
 * @returns Value 0 to 1 (0 when the slot is missing).
 */
function vrInputButtonValue(gamepad: Gamepad, slot: number): number {
  return gamepad.buttons[slot]?.value ?? 0;
}

/**
 * Reads whether a button is pressed or touched.
 *
 * @param gamepad Gamepad.
 * @param slot Button slot.
 * @param touchedCounts Also count a touch.
 * @returns True when pressed (or touched).
 */
function vrInputButtonDown(gamepad: Gamepad, slot: number, touchedCounts = false): boolean {
  const button = gamepad.buttons[slot];
  if (!button) return false;
  return button.pressed || (touchedCounts && button.touched);
}

/**
 * Writes one frame of "xr-standard" gamepad values.
 *
 * @param gamepad Gamepad of a WebXR input source.
 * @param target Destination.
 * @returns The target.
 */
export function vrInputValuesFromGamepad(gamepad: Gamepad, target: VrInputValues): VrInputValues {
  target.trigger = vrInputButtonValue(gamepad, VR_INPUT_GAMEPAD_TRIGGER);
  target.squeeze = vrInputButtonValue(gamepad, VR_INPUT_GAMEPAD_SQUEEZE);
  target.stickX = gamepad.axes[VR_INPUT_GAMEPAD_STICK_X] ?? 0;
  target.stickY = -(gamepad.axes[VR_INPUT_GAMEPAD_STICK_Y] ?? 0);
  target.stickPressed = vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_STICK_PRESS);
  target.primaryPressed = vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_PRIMARY);
  target.secondaryPressed = vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_SECONDARY);
  target.thumbTouching =
    vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_STICK_PRESS, true) ||
    vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_PRIMARY, true) ||
    vrInputButtonDown(gamepad, VR_INPUT_GAMEPAD_SECONDARY, true);
  return target;
}

/**
 * One VR hand's buttons over time: the analog values of this frame and which
 * buttons went down or up since the last frame. Analog trigger and grip use a
 * press and a lower release threshold so a half pull does not flicker.
 */
export class VrInputHand {
  readonly values: VrInputValues = vrInputValuesIdle();
  private readonly down = new Set<VrInputButton>();
  private readonly wasDown = new Set<VrInputButton>();

  /**
   * Takes this frame's values.
   *
   * @param values Values (copied).
   */
  sample(values: VrInputValues): void {
    Object.assign(this.values, values);
    this.wasDown.clear();
    this.down.forEach((button) => this.wasDown.add(button));
    this.analogSample('trigger', values.trigger);
    this.analogSample('squeeze', values.squeeze);
    this.digitalSample('stick', values.stickPressed);
    this.digitalSample('primary', values.primaryPressed);
    this.digitalSample('secondary', values.secondaryPressed);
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
   * @returns True on the frame it was pressed.
   */
  wasPressed(button: VrInputButton): boolean {
    return this.down.has(button) && !this.wasDown.has(button);
  }

  /**
   * Tells whether a button came up this frame.
   *
   * @param button Button.
   * @returns True on the frame it was released.
   */
  wasReleased(button: VrInputButton): boolean {
    return !this.down.has(button) && this.wasDown.has(button);
  }

  /**
   * Updates an analog button with press and release thresholds.
   *
   * @param button Button.
   * @param value Analog value.
   */
  private analogSample(button: VrInputButton, value: number): void {
    const threshold = this.down.has(button) ? VR_INPUT_ANALOG_RELEASE : VR_INPUT_ANALOG_PRESS;
    this.digitalSample(button, value >= threshold);
  }

  /**
   * Updates a digital button.
   *
   * @param button Button.
   * @param pressed Whether it is pressed.
   */
  private digitalSample(button: VrInputButton, pressed: boolean): void {
    if (pressed) this.down.add(button);
    else this.down.delete(button);
  }
}
