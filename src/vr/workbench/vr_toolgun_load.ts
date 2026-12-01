import type { VrWorkbenchTool } from './vr_workbench_tool.js';

/** The tool loaded into the toolgun, shared by the bench and the gun. */
export class VrToolgunLoad {
  private tool: VrWorkbenchTool | null = null;
  private version = 0;

  /**
   * Loads a tool.
   *
   * @param tool Tool, or null to empty the gun.
   */
  set(tool: VrWorkbenchTool | null): void {
    this.tool = tool;
    this.version++;
  }

  /**
   * Returns the loaded tool.
   *
   * @returns Tool, or null.
   */
  get(): VrWorkbenchTool | null {
    return this.tool;
  }

  /**
   * Returns a number that changes with every load (redraw the display).
   *
   * @returns Version.
   */
  getVersion(): number {
    return this.version;
  }
}
