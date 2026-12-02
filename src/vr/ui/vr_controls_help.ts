/** One line of the VR controls list: the input and what it does. */
export interface VrControlsHelpLine {
  input: string;
  action: string;
}

/** The VR controls, as listed in the Debug Menu's VR tab. */
export const VR_CONTROLS_HELP: readonly VrControlsHelpLine[] = [
  {
    input: 'Off-Hand Stick',
    action: 'Walk where you look, or where the off hand points (Comfort: Stick Follows Hand); click in to run',
  },
  { input: 'Off-Hand A / X', action: 'Jump' },
  {
    input: 'Off-Hand Trigger',
    action: 'Grapple beam: rest a finger on it to see the aim line and landing ring, pull to fire, hold to be pulled',
  },
  { input: 'Off-Hand B / Y (Index: Trackpad Press)', action: 'Set up the keyboard in front of you, or put it away' },
  { input: 'Dominant Stick Left / Right', action: 'Snap turn 45°' },
  { input: 'Dominant Stick Forward', action: 'Aim a teleport arc, let go to jump there' },
  { input: 'Dominant Stick Back / Click In', action: 'Undo / redo the last edit' },
  {
    input: 'Dominant Trigger (Laser)',
    action: 'Left mouse button in the world: select, drag gizmos and bounds handles, use the active tool',
  },
  { input: 'Dominant A (Laser)', action: 'Right mouse button (tool menus and cancel)' },
  {
    input: 'Dominant B (Index: Trackpad Press)',
    action: 'Bring the workbench in front of you, or send it away',
  },
  {
    input: 'Grip (Squeeze)',
    action: 'Pick up a toy in reach (off the floor too), the toolgun or a workbench handle; let go mid-swing to throw',
  },
  {
    input: 'Grip + A / X',
    action: 'Toy button: take a fresh toy of the picked kind, or swap the held toy for the next kind',
  },
  {
    input: 'Fingertip On A Workbench Button',
    action: 'Pick a tab or page (Toys: which toy a grip takes), or run a tool and load it into the toolgun',
  },
  {
    input: 'Dominant Grip On The Toolgun',
    action:
      'Squeeze to take the toolgun (it stays in hand; squeeze again to put it back). Trigger: a tool mode clicks, an action fires; fired at an object, a selection action picks it first',
  },
  {
    input: 'Fingertips On The Keys',
    action: 'Play the keyboard (each finger is its own key, strike harder to play louder)',
  },
  { input: 'Walk In Your Room', action: 'The body follows you; walls push you back' },
  {
    input: 'Bare Hands: Pinch / Fist',
    action: 'No controllers: pinch is the trigger, a fist the grip (a fist in empty air takes a fresh toy)',
  },
  {
    input: 'Bare Hands: Handshake Pose + Pinch / Swipe',
    action: 'No controllers: hold a hand on its edge and pinch to teleport, or swipe left or right to snap turn',
  },
  {
    input: 'Debug Menu > VR',
    action: 'Dominant Hand (left or right), Finger Gestures On Controllers (off by default), Input Test',
  },
];

/** The desktop simulator's keys, as listed in the Debug Menu's VR tab. */
export const VR_SIM_CONTROLS_HELP: readonly VrControlsHelpLine[] = [
  { input: 'W A S D (Shift Runs)', action: 'Left stick: walk where you look' },
  { input: 'Arrow Keys', action: 'Look around (turn your head)' },
  { input: 'Q / E', action: 'Snap turn 45°' },
  { input: 'Hold T', action: 'Aim a teleport arc, let go to jump there' },
  { input: 'Z / X', action: 'Right stick back (undo) / right stick click (redo)' },
  { input: 'Space', action: 'X: jump' },
  { input: 'Mouse', action: 'Aim the right hand laser at what is under the cursor' },
  { input: 'Left / Right Click', action: 'Right trigger (laser left mouse) / A (laser right mouse)' },
  { input: 'H, Then Mouse Wheel', action: 'Reach the right hand out along the cursor, wheel sets how far' },
  { input: 'G', action: 'Right grip: toolgun, toys, workbench handles (G + right click: toy button)' },
  { input: 'B', action: 'Bring the workbench, or send it away' },
  { input: 'F / V', action: 'Left trigger (grapple) / left grip' },
  { input: 'Y', action: 'Keyboard in front of you, or away' },
  { input: 'Esc', action: 'Leave the simulator' },
];
