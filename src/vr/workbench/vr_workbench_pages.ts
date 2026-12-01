import { vrWorkbenchCategories } from './vr_workbench_catalog.js';
import {
  VR_WORKBENCH_TABS,
  VR_WORKBENCH_TOOLS_PER_PAGE,
  vrWorkbenchPageCount,
  vrWorkbenchPageStep,
} from './vr_workbench_layout.js';
import type { VrWorkbenchTool } from './vr_workbench_tool.js';

/**
 * Which part of the arsenal the bench shows: the category tabs in view, the
 * picked category and the page of its tools.
 */
export class VrWorkbenchPages {
  private tools: VrWorkbenchTool[] = [];
  private categories: string[] = [];
  private category = '';
  private tabOffset = 0;
  private page = 0;

  /**
   * Takes a fresh catalog (keeps the picked category when it still exists).
   *
   * @param tools Catalog.
   */
  catalogSet(tools: VrWorkbenchTool[]): void {
    this.tools = tools;
    this.categories = vrWorkbenchCategories(tools);
    if (!this.categories.includes(this.category)) this.category = this.categories[0] ?? '';
    this.page = Math.min(this.page, this.pageCount() - 1);
    this.tabOffset = Math.min(this.tabOffset, Math.max(0, this.categories.length - VR_WORKBENCH_TABS));
  }

  /**
   * Returns the tool on a tile of the current page.
   *
   * @param slot Tile slot.
   * @returns Tool, or null.
   */
  toolAt(slot: number): VrWorkbenchTool | null {
    return this.categoryTools()[this.page * VR_WORKBENCH_TOOLS_PER_PAGE + slot] ?? null;
  }

  /**
   * Returns the category on a tab.
   *
   * @param slot Tab slot.
   * @returns Category, or null.
   */
  tabAt(slot: number): string | null {
    return this.categories[this.tabOffset + slot] ?? null;
  }

  /**
   * Picks the category on a tab.
   *
   * @param slot Tab slot.
   */
  tabPick(slot: number): void {
    const category = this.tabAt(slot);
    if (!category) return;
    this.category = category;
    this.page = 0;
  }

  /**
   * Scrolls the tabs.
   *
   * @param step -1 or 1.
   */
  tabsStep(step: number): void {
    const maxOffset = Math.max(0, this.categories.length - VR_WORKBENCH_TABS);
    this.tabOffset = Math.min(maxOffset, Math.max(0, this.tabOffset + step));
  }

  /**
   * Turns the page.
   *
   * @param step -1 or 1.
   */
  pageStep(step: number): void {
    this.page = vrWorkbenchPageStep(this.page, step, this.pageCount());
  }

  /**
   * Returns the picked category.
   *
   * @returns Category.
   */
  getCategory(): string {
    return this.category;
  }

  /**
   * Describes the view for the display.
   *
   * @returns Text such as "Edit · Page 1 / 2".
   */
  describe(): string {
    return `${this.category} · Page ${this.page + 1} / ${this.pageCount()}`;
  }

  /**
   * Returns the picked category's tools.
   *
   * @returns Tools.
   */
  private categoryTools(): VrWorkbenchTool[] {
    return this.tools.filter((tool) => tool.category === this.category);
  }

  /**
   * Counts the picked category's pages.
   *
   * @returns Pages.
   */
  private pageCount(): number {
    return vrWorkbenchPageCount(this.categoryTools().length, VR_WORKBENCH_TOOLS_PER_PAGE);
  }
}
