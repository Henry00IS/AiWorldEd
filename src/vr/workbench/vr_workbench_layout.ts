/** Bench size and heights (meters); the player stands on the +Z side. */
export const VR_WORKBENCH_WIDTH = 1.16;
export const VR_WORKBENCH_DEPTH = 0.52;
export const VR_WORKBENCH_TOP_HEIGHT = 0.86;
export const VR_WORKBENCH_TOP_THICKNESS = 0.04;

/** Tool tile grid. */
export const VR_WORKBENCH_COLUMNS = 4;
export const VR_WORKBENCH_ROWS = 3;
export const VR_WORKBENCH_TOOLS_PER_PAGE = VR_WORKBENCH_COLUMNS * VR_WORKBENCH_ROWS;

/** Category tabs shown at once. */
export const VR_WORKBENCH_TABS = 5;

/** Button footprint sizes. */
export const VR_WORKBENCH_TILE_WIDTH = 0.19;
export const VR_WORKBENCH_TILE_DEPTH = 0.075;
export const VR_WORKBENCH_TAB_WIDTH = 0.15;
export const VR_WORKBENCH_TAB_DEPTH = 0.055;
export const VR_WORKBENCH_ARROW_WIDTH = 0.07;
export const VR_WORKBENCH_BUTTON_HEIGHT = 0.012;

/** What a bench button does. */
export type VrWorkbenchButtonRole =
  | { kind: 'tool'; slot: number }
  | { kind: 'tab'; slot: number }
  | { kind: 'page'; step: number }
  | { kind: 'tabs'; step: number };

/** One poke button on the bench top (center in bench space, on the top surface). */
export interface VrWorkbenchButton {
  role: VrWorkbenchButtonRole;
  x: number;
  z: number;
  width: number;
  depth: number;
}

/** Gap between buttons. */
const VR_WORKBENCH_GAP = 0.012;

/** Z of the tab row (front, nearest the player) and the first tool row. */
const VR_WORKBENCH_TAB_Z = VR_WORKBENCH_DEPTH / 2 - 0.05;
const VR_WORKBENCH_TOOL_Z = VR_WORKBENCH_TAB_Z - 0.1;

/**
 * Builds the tool tiles: a 4 by 3 grid, the first row nearest the player.
 *
 * @returns Buttons.
 */
function vrWorkbenchToolButtons(): VrWorkbenchButton[] {
  const buttons: VrWorkbenchButton[] = [];
  const span = VR_WORKBENCH_COLUMNS * VR_WORKBENCH_TILE_WIDTH + (VR_WORKBENCH_COLUMNS - 1) * VR_WORKBENCH_GAP;
  const left = -span / 2 + VR_WORKBENCH_TILE_WIDTH / 2 - VR_WORKBENCH_ARROW_WIDTH / 2;
  for (let slot = 0; slot < VR_WORKBENCH_TOOLS_PER_PAGE; slot++) {
    const column = slot % VR_WORKBENCH_COLUMNS;
    const row = Math.floor(slot / VR_WORKBENCH_COLUMNS);
    buttons.push({
      role: { kind: 'tool', slot },
      x: left + column * (VR_WORKBENCH_TILE_WIDTH + VR_WORKBENCH_GAP),
      z: VR_WORKBENCH_TOOL_Z - row * (VR_WORKBENCH_TILE_DEPTH + VR_WORKBENCH_GAP),
      width: VR_WORKBENCH_TILE_WIDTH,
      depth: VR_WORKBENCH_TILE_DEPTH,
    });
  }
  return buttons;
}

/**
 * Builds the category tabs and the arrows that scroll them and the pages.
 *
 * @returns Buttons.
 */
function vrWorkbenchNavigationButtons(): VrWorkbenchButton[] {
  const buttons: VrWorkbenchButton[] = [];
  const span = VR_WORKBENCH_TABS * VR_WORKBENCH_TAB_WIDTH + (VR_WORKBENCH_TABS - 1) * VR_WORKBENCH_GAP;
  const left = -span / 2 + VR_WORKBENCH_TAB_WIDTH / 2;
  for (let slot = 0; slot < VR_WORKBENCH_TABS; slot++) {
    const x = left + slot * (VR_WORKBENCH_TAB_WIDTH + VR_WORKBENCH_GAP);
    buttons.push({
      role: { kind: 'tab', slot },
      x,
      z: VR_WORKBENCH_TAB_Z,
      width: VR_WORKBENCH_TAB_WIDTH,
      depth: VR_WORKBENCH_TAB_DEPTH,
    });
  }
  const tabArrowX = span / 2 + VR_WORKBENCH_GAP + VR_WORKBENCH_ARROW_WIDTH / 2;
  const arrow = (role: VrWorkbenchButtonRole, x: number, z: number, depth: number): VrWorkbenchButton => ({
    role,
    x,
    z,
    width: VR_WORKBENCH_ARROW_WIDTH,
    depth,
  });
  const pageX = VR_WORKBENCH_WIDTH / 2 - VR_WORKBENCH_ARROW_WIDTH / 2 - 0.02;
  const pageZ = VR_WORKBENCH_TOOL_Z - (VR_WORKBENCH_TILE_DEPTH + VR_WORKBENCH_GAP);
  buttons.push(
    arrow({ kind: 'tabs', step: -1 }, -tabArrowX, VR_WORKBENCH_TAB_Z, VR_WORKBENCH_TAB_DEPTH),
    arrow({ kind: 'tabs', step: 1 }, tabArrowX, VR_WORKBENCH_TAB_Z, VR_WORKBENCH_TAB_DEPTH),
    arrow({ kind: 'page', step: -1 }, pageX, pageZ + VR_WORKBENCH_TILE_DEPTH / 2 + 0.006, VR_WORKBENCH_TILE_DEPTH),
    arrow({ kind: 'page', step: 1 }, pageX, pageZ - VR_WORKBENCH_TILE_DEPTH / 2 - 0.006, VR_WORKBENCH_TILE_DEPTH),
  );
  return buttons;
}

/**
 * Lays out every poke button of the bench top.
 *
 * @returns Buttons: tools first, then tabs and arrows.
 */
export function vrWorkbenchButtons(): VrWorkbenchButton[] {
  return [...vrWorkbenchToolButtons(), ...vrWorkbenchNavigationButtons()];
}

/**
 * Number of pages a list fills.
 *
 * @param count Items.
 * @param perPage Items per page.
 * @returns Pages (at least 1).
 */
export function vrWorkbenchPageCount(count: number, perPage: number): number {
  return Math.max(1, Math.ceil(count / perPage));
}

/**
 * Steps a page index, wrapping around.
 *
 * @param page Current page.
 * @param step Step.
 * @param pages Page count.
 * @returns New page.
 */
export function vrWorkbenchPageStep(page: number, step: number, pages: number): number {
  return (((page + step) % pages) + pages) % pages;
}
