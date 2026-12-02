/** One line of the VR controls list: the input and what it does. */
export interface VrControlsHelpLine {
  input: string;
  action: string;
}

/** The VR controls, as listed in the Debug Menu's VR tab. */
export const VR_CONTROLS_HELP: readonly VrControlsHelpLine[] = [
  {
    input: 'Left Stick',
    action: 'Walk where you look, or where the left controller points (Comfort: Stick Follows Hand); click in to run',
  },
  { input: 'Right Stick Left / Right', action: 'Snap turn 45°' },
  { input: 'Right Stick Forward', action: 'Aim a teleport arc, let go to jump there' },
  { input: 'Right Stick Back / Click In', action: 'Undo / redo the last edit' },
  {
    input: 'Tracked Hand: Handshake Pose + Pinch',
    action: 'No controllers: hold a hand on its edge (thumb up) and pinch to aim a teleport arc, let go to jump there',
  },
  {
    input: 'Tracked Hand: Handshake Pose + Swipe',
    action: 'No controllers: hold a hand on its edge and swipe it left or right to snap turn 45° (no pinch needed)',
  },
  { input: 'X', action: 'Jump' },
  {
    input: 'Right Laser + Trigger (Or Pinch)',
    action: 'Left mouse button in the world: select, drag gizmos and bounds handles, use the active tool',
  },
  { input: 'B', action: 'Bring the workbench in front of you, or send it away' },
  {
    input: 'Fingertip On A Workbench Button',
    action: 'Pick a category tab or page, or run a tool and load it into the toolgun',
  },
  { input: 'Grip A Workbench Handle', action: 'Carry the workbench and turn it' },
  {
    input: 'Right Grip On The Toolgun',
    action: 'Pick up the toolgun: the laser leaves its muzzle; trigger fires a loaded action',
  },
  { input: 'Right Laser + A', action: 'Right mouse button (tool menus and cancel)' },
  { input: 'Walk In Your Room', action: 'The body follows you; walls push you back' },
  {
    input: 'Grip (Or Make A Fist)',
    action: 'Pick up a toy near your hand, or take a fresh one; let go mid-swing to throw',
  },
  {
    input: 'Left Trigger (Or Left Pinch)',
    action: 'Fire the grapple beam where the left hand aims; hold to be pulled, let go to release',
  },
  { input: 'Left Y', action: 'Set up the keyboard in front of you, or put it away' },
  {
    input: 'Fingertips On The Keys',
    action: 'Play the keyboard (each finger is its own key, strike harder to play louder)',
  },
  {
    input: 'Workbench Comfort Tab',
    action: 'Turn the comfort vignette on or off while moving; make the stick follow the head or the left hand',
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
  { input: 'G', action: 'Right grip: toolgun, toys, workbench handles' },
  { input: 'B', action: 'Bring the workbench, or send it away' },
  { input: 'F / V', action: 'Left trigger (grapple) / left grip' },
  { input: 'Y', action: 'Keyboard in front of you, or away' },
  { input: 'Esc', action: 'Leave the simulator' },
];
