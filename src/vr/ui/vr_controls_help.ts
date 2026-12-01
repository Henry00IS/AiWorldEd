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
  { input: 'A / X', action: 'Jump' },
  { input: 'Walk In Your Room', action: 'The body follows you; walls push you back' },
];
