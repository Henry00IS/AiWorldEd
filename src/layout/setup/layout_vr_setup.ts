import type { PanelDebugMenu } from '@/ui/debug_menu/panel_debug_menu.js';
import { getActiveThemeViewportPalette } from '@/viewports/theme/theme_viewport_palette.js';
import { VrDebugMenuTab } from '@/vr/ui/vr_debug_menu_tab.js';
import { vrFeaturesBuild } from '@/vr/vr_features_build.js';
import { VrSystem } from '@/vr/vr_system.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';

/**
 * Creates the VR mode and puts its tab into the Debug Menu.
 *
 * @param host What the editor hands the VR system (the clear color defaults to
 *   the viewport background).
 * @param debugMenu Debug Menu, or null when it is not built.
 * @returns VR system.
 */
export function setupLayoutVr(
  host: Omit<VrSystemHost, 'clearColor'> & Partial<Pick<VrSystemHost, 'clearColor'>>,
  debugMenu: PanelDebugMenu | null,
): VrSystem {
  const system = new VrSystem(
    { clearColor: () => getActiveThemeViewportPalette().viewportBackground, ...host },
    vrFeaturesBuild,
  );
  debugMenu?.tabAdd(new VrDebugMenuTab(system));
  return system;
}
