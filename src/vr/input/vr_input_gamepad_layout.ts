/**
 * Button and axis slots of the WebXR "xr-standard" gamepad mapping: buttons 0
 * trigger, 1 squeeze, 2 touchpad, 3 thumbstick press, 4 A/X, 5 B/Y; axes 0-1
 * touchpad, 2-3 thumbstick. Chrome's Valve Index mapping (profiles
 * "valve-index", "generic-trigger-squeeze-touchpad-thumbstick") has no B:
 * buttons stop at A (index 4), and the squeeze value is the grip force.
 */
export const VR_INPUT_GAMEPAD_TRIGGER = 0;
export const VR_INPUT_GAMEPAD_SQUEEZE = 1;
export const VR_INPUT_GAMEPAD_TOUCHPAD = 2;
export const VR_INPUT_GAMEPAD_STICK_PRESS = 3;
export const VR_INPUT_GAMEPAD_PRIMARY = 4;
export const VR_INPUT_GAMEPAD_SECONDARY = 5;
export const VR_INPUT_GAMEPAD_TOUCHPAD_X = 0;
export const VR_INPUT_GAMEPAD_TOUCHPAD_Y = 1;
export const VR_INPUT_GAMEPAD_STICK_X = 2;
export const VR_INPUT_GAMEPAD_STICK_Y = 3;

/** Analog value above which a trigger or grip counts as pressed. */
export const VR_INPUT_ANALOG_PRESS = 0.55;

/** Analog value below which a pressed trigger or grip counts as released. */
export const VR_INPUT_ANALOG_RELEASE = 0.35;

/**
 * Grip force above which a force-sensing grip (Index Knuckles) counts as
 * pressed: a real squeeze, not fingers merely curled around the handle.
 */
export const VR_INPUT_GRIP_FORCE_PRESS = 0.3;

/** Grip force below which a pressed force-sensing grip counts as released. */
export const VR_INPUT_GRIP_FORCE_RELEASE = 0.12;

/** Touchpad force or value above which the touchpad counts as pressed. */
export const VR_INPUT_TOUCHPAD_PRESS = 0.5;

/** Touchpad force or value below which a pressed touchpad counts as released. */
export const VR_INPUT_TOUCHPAD_RELEASE = 0.3;

/** Trigger value above which a resting finger counts as aiming. */
export const VR_INPUT_TRIGGER_AIM = 0.05;
