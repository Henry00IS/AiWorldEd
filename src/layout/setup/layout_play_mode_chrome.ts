import type { ControllerSelectionVisual } from '@/selection/object/controller_selection_visual.js';
import type { PolicyEditorOverlay } from '@/tools/overlay/policy_editor_overlay.js';
import { PLAY_MODE_SESSION_KEY } from '@/tools/session/editor_tool_session_keys.js';

/** Dependencies used to hide editor overlays and hover chrome during play mode. */
export interface LayoutPlayModeChromeDeps {
  editorOverlayPolicy: PolicyEditorOverlay;
  selectionVisualController: ControllerSelectionVisual | undefined;
  toolsPaletteController: { setHoverChromeSuspended: (suspended: boolean) => void } | undefined;
  isEditModeActive: () => boolean;
  refreshOverlays: () => void;
}

/**
 * Suppresses editor overlays, selection outlines, and per-viewport hover tool
 * chrome while play mode is active, and restores them when exiting play mode.
 *
 * @param isPlaying True when entering play mode, false when returning to
 *   editing.
 * @param deps Editor layout overlay and chrome controllers.
 */
export function applyPlayModeEditorChrome(isPlaying: boolean, deps: LayoutPlayModeChromeDeps): void {
  if (isPlaying) {
    deps.editorOverlayPolicy.suppress(PLAY_MODE_SESSION_KEY);
  } else {
    deps.editorOverlayPolicy.releaseSuppress(PLAY_MODE_SESSION_KEY);
  }
  deps.selectionVisualController?.setObjectSelectionChromeEnabled(!isPlaying && !deps.isEditModeActive());
  deps.toolsPaletteController?.setHoverChromeSuspended(isPlaying);
  deps.refreshOverlays();
}
