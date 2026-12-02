import { Theme } from '@/theme.js';

/** Colors of the VR helpers: the editor's orange selection and dark blue. */
export const VR_THEME = {
  accent: Theme.selectionColor,
  invalid: 0x8a2f2f,
  laser: 0xffb070,
  laserIdle: 0x9fb6d8,
  laserWidget: 0xfff3dc,
  benchTop: 0x1b2333,
  benchFrame: 0x0d1118,
  benchTrim: Theme.selectionColor,
  displayBackground: '#05080f',
  displayText: '#ffb070',
  displayMuted: '#6d7d96',
  displayWorking: '#ffe27a',
  skin: 0xd9a385,
} as const;
