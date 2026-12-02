/** How a workbench tool acts when used. */
export type VrWorkbenchToolKind = 'mode' | 'action' | 'toggle';

/**
 * One tool of the workbench: an editor tool mode, a menu or toolbar action, a
 * laser modifier or a toy, always run through the editor's own entry point.
 */
export interface VrWorkbenchTool {
  /** Stable id (category and label). */
  id: string;
  /** Category tab it sits under. */
  category: string;
  /** Name shown on the tile and the toolgun display. */
  label: string;
  /**
   * Mode: switches the editor tool, the laser then uses it. Action: runs once
   * per trigger. Toggle: flips a state.
   */
  kind: VrWorkbenchToolKind;
  /** Runs the tool. */
  run: () => void;
  /**
   * Tells whether it can run now.
   *
   * @returns True when enabled.
   */
  isEnabled: () => boolean;
  /**
   * Tells whether a toggle is on (or a mode is active).
   *
   * @returns True when on.
   */
  isOn?: () => boolean;
  /** CSS color of a bar under the label (color tiles). */
  swatch?: string;
  /** Picture left of the label once loaded (texture tiles), or null meanwhile. */
  thumbnail?: () => CanvasImageSource | null;
}

/**
 * Builds a tool's id.
 *
 * @param category Category.
 * @param label Label.
 * @returns Id.
 */
export function vrWorkbenchToolId(category: string, label: string): string {
  return `${category}/${label}`;
}
