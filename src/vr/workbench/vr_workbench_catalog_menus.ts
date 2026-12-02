import { menuRegistry, type MenuRegistration } from '@/ui/menu/menu_registry.js';
import { isMenuAction, isMenuSubmenu, type ToolbarMenuEntry } from '@/ui/menu/menu_types.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** Menus that change sessions or rooms, not the world (left out of VR). */
const VR_WORKBENCH_SKIPPED_MENUS = new Set(['Collaborate']);

/** Labels that open a desktop dialog (not visible in the headset). */
const VR_WORKBENCH_DIALOG_LABEL = /(\u2026|\.\.\.)$/;

/**
 * Check mark a menu puts before its current choice. Left off the bench's names
 * (they stay the same whichever choice is current, and the glyph would need a
 * fallback font on the toolgun's screen); the tile lights up instead.
 */
const VR_WORKBENCH_CHECK_MARK = /^\u2713\s*/;

/**
 * Collects the runnable items of a menu tree as workbench tools.
 *
 * @param category Category (the top menu).
 * @param prefix Submenu path above the entries.
 * @param entries Entries.
 * @param tools Destination.
 */
function vrWorkbenchMenuCollect(
  category: string,
  prefix: string,
  entries: readonly ToolbarMenuEntry[],
  tools: VrWorkbenchTool[],
): void {
  for (const entry of entries) {
    if (isMenuSubmenu(entry)) {
      if (entry.isVisible && !entry.isVisible()) continue;
      const children = entry.childrenLive?.() ?? entry.children;
      vrWorkbenchMenuCollect(category, prefix ? `${prefix} ${entry.label}` : entry.label, children, tools);
      continue;
    }
    if (!isMenuAction(entry) || (entry.isVisible && !entry.isVisible())) continue;
    const live = (): string => entry.labelLive?.() ?? entry.label;
    const label = live().replace(VR_WORKBENCH_CHECK_MARK, '');
    if (VR_WORKBENCH_DIALOG_LABEL.test(label)) continue;
    const name = prefix && !label.startsWith(prefix) ? `${prefix}: ${label}` : label;
    tools.push({
      id: vrWorkbenchToolId(category, name),
      category,
      label: name,
      kind: 'action',
      run: () => entry.onClick(),
      isEnabled: () => (entry.isEnabled ? entry.isEnabled() : true),
      isOn: () => VR_WORKBENCH_CHECK_MARK.test(live()),
    });
  }
}

/**
 * Lists every runnable item of the editor's menus (the same registry the AI
 * tools use), so new menu items show up on the workbench by themselves.
 *
 * @param menus Registered menus.
 * @returns Tools, menu by menu.
 */
export function vrWorkbenchCatalogMenus(menus: readonly MenuRegistration[] = menuRegistry.list()): VrWorkbenchTool[] {
  const tools: VrWorkbenchTool[] = [];
  for (const menu of menus) {
    if (VR_WORKBENCH_SKIPPED_MENUS.has(menu.path)) continue;
    vrWorkbenchMenuCollect(menu.path, '', menu.entries(), tools);
  }
  return tools;
}
