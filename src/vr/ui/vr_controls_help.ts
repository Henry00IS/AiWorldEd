/** One line of the VR controls list: the input and what it does. */
export interface VrControlsHelpLine {
  input: string;
  action: string;
}

/** The VR controls, as listed in the Debug Menu's VR tab. */
export const VR_CONTROLS_HELP: readonly VrControlsHelpLine[] = [
  { input: 'Left Stick', action: 'Walk where you look (click in to run)' },
  { input: 'Right Stick Left / Right', action: 'Snap turn 45°' },
  { input: 'Right Stick Forward', action: 'Aim a teleport arc, let go to jump there' },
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
  { input: 'Fingertips On The Keys', action: 'Play the keyboard (each finger is its own key)' },
];
