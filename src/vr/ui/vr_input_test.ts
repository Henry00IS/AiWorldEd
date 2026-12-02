import type { VrHand } from '@/vr/hands/vr_hand.js';
import type { VrHandSlot } from '@/vr/input/vr_hand_slot.js';
import type { VrInputButton } from '@/vr/input/vr_input_hand.js';
import { vrInputSettings, type VrInputSettings } from '@/vr/input/vr_input_settings.js';

/** How often the live readout refreshes (milliseconds). */
export const VR_INPUT_TEST_MILLISECONDS = 150;

/** Buttons the readout lists, with their names on the controller. */
const VR_INPUT_TEST_BUTTONS: readonly [VrInputButton, string][] = [
  ['trigger', 'Trigger'],
  ['squeeze', 'Grip'],
  ['primary', 'A'],
  ['secondary', 'B (Or Pad Press)'],
  ['touchpad', 'Pad Press'],
  ['stick', 'Stick Click'],
  ['gripPrimary', 'Toy Button (Grip + A)'],
];

/**
 * Formats a signed axis value.
 *
 * @param value Value.
 * @returns E.g. "+0.25".
 */
function vrInputTestAxis(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;
}

/**
 * Describes one hand's input for the Debug Menu's Input Test: the source, its
 * mode, the analog values and the buttons held, so a binding can be checked by
 * pressing it.
 *
 * @param slot Hand slot.
 * @param hand Hand (gesture state), or null.
 * @param settings Input choices.
 * @returns Lines.
 */
export function vrInputTestLines(
  slot: VrHandSlot,
  hand: VrHand | null,
  settings: VrInputSettings = vrInputSettings,
): string[] {
  const role = settings.getDominant() === slot.handedness ? 'dominant' : 'off hand';
  const name = `${slot.handedness === 'left' ? 'Left' : 'Right'} (${role})`;
  if (!slot.isConnected()) return [`${name}: not connected`];
  const values = slot.input.values;
  const grip = slot.input.getGripThresholds();
  const held = VR_INPUT_TEST_BUTTONS.filter(([button]) => slot.input.isHeld(button)).map(([, label]) => label);
  return [
    `${name}: ${vrInputTestSource(slot)}`,
    `  trigger ${values.trigger.toFixed(2)}${values.triggerTouched ? ' (touched)' : ''} · grip ${values.squeeze.toFixed(2)} (press ${grip.press}, release ${grip.release})`,
    `  stick ${vrInputTestAxis(values.stickX)} ${vrInputTestAxis(values.stickY)} · pad ${vrInputTestAxis(values.touchpadX)} ${vrInputTestAxis(values.touchpadY)} press ${values.touchpad.toFixed(2)}`,
    `  held: ${held.join(', ') || 'nothing'}`,
    `  gestures: ${hand?.isGestureInput() ? 'on' : 'off'} · select ${hand?.select.isHeld() ? 'held' : 'up'} · grab ${hand?.grab.isHeld() ? 'held' : 'up'}`,
  ];
}

/**
 * Describes the input source of a hand.
 *
 * @param slot Hand slot.
 * @returns E.g. "controller, valve-index, finger joints, 5 buttons 4 axes".
 */
function vrInputTestSource(slot: VrHandSlot): string {
  if (slot.isSimulated) return 'simulator';
  const source = slot.source;
  const mode = slot.isController() ? 'controller' : 'bare hand';
  const profile = source?.profiles?.[0] ?? 'no profile';
  const joints = slot.isHandTracked() ? ', finger joints' : '';
  const pad = source?.gamepad;
  const counts = pad ? `, ${pad.buttons.length} buttons ${pad.axes.length} axes` : '';
  return `${mode}, ${profile}${joints}${counts}`;
}
