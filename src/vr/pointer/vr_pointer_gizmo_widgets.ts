import type * as THREE from 'three';
import { managerMouseCursor } from '@/input/manager_mouse_cursor.js';
import type { GizmoHandle } from '@/transform/gizmo/gizmo_handle.js';
import type { GizmoRaycaster } from '@/transform/gizmo/gizmo_raycaster.js';
import type { GizmoTransform } from '@/transform/gizmo/gizmo_transform.js';
import type { VrPointerWidgetFinder, VrPointerWidgetPick } from './vr_pointer_widgets.js';

/** CSS cursors that mean "nothing to grab here". */
const VR_POINTER_PLAIN_CURSORS = new Set(['', 'auto', 'default']);

/** The editor viewport whose gizmo the laser hovers. */
export interface VrPointerGizmoViewport {
  /**
   * Returns the viewport gizmo group.
   *
   * @returns Group, or null.
   */
  getGizmoGroup(): THREE.Group | null;
  /**
   * Returns the viewport camera.
   *
   * @returns Camera.
   */
  getCamera(): THREE.Camera;
}

/**
 * Wraps a gizmo handle as a laser widget: lit with the gizmo's own hover color,
 * and never unlit while the gizmo drags it.
 *
 * @param gizmo Transform gizmo.
 * @param handle Handle.
 * @returns Widget pick.
 */
export function vrPointerGizmoHandlePick(gizmo: GizmoTransform, handle: GizmoHandle): VrPointerWidgetPick {
  return {
    key: handle,
    highlight: (isOn) => {
      if (isOn || gizmo.getActiveHandle() !== handle) handle.setHoverColor(isOn);
    },
    isHighlighted: () => handle.isHoveredState(),
  };
}

/**
 * Wraps the editor's own hover cursor (a bounds resize grip lights itself and
 * sets a resize cursor) as a laser widget.
 *
 * @param cursor CSS cursor.
 * @returns Widget pick.
 */
export function vrPointerCursorPick(cursor: string): VrPointerWidgetPick {
  return { key: `cursor:${cursor}`, highlight: () => undefined, isHighlighted: () => true };
}

/**
 * Finds the transform gizmo handle under the laser on the borrowed viewport,
 * else any widget the editor's hover cursor marks.
 *
 * @param tools Transform gizmo and its raycaster (read when the laser looks).
 * @param viewport Borrowed viewport, or null.
 * @returns Widget finder.
 */
export function vrPointerGizmoWidgetFinder(
  tools: () => { gizmo: GizmoTransform; raycaster: GizmoRaycaster },
  viewport: () => VrPointerGizmoViewport | null,
): VrPointerWidgetFinder {
  const handles = new Map<GizmoHandle, VrPointerWidgetPick>();
  const cursors = new Map<string, VrPointerWidgetPick>();
  return (origin, direction) => {
    const view = viewport();
    const group = view?.getGizmoGroup() ?? null;
    const { gizmo, raycaster } = tools();
    const handle =
      view && group ? raycaster.pickHandleOnRay(gizmo.getHandles(), view.getCamera(), origin, direction, group) : null;
    if (handle)
      return handles.get(handle) ?? vrPointerPickKeep(handles, handle, vrPointerGizmoHandlePick(gizmo, handle));
    const cursor = managerMouseCursor.getAppliedCursorCss();
    if (VR_POINTER_PLAIN_CURSORS.has(cursor)) return null;
    return cursors.get(cursor) ?? vrPointerPickKeep(cursors, cursor, vrPointerCursorPick(cursor));
  };
}

/**
 * Keeps a new pick for its key, so a laser resting on a widget reuses it
 * instead of wrapping the widget anew every frame.
 *
 * @param cache Picks by key.
 * @param key Handle or cursor.
 * @param pick New pick.
 * @returns The pick.
 */
export function vrPointerPickKeep<K>(
  cache: Map<K, VrPointerWidgetPick>,
  key: K,
  pick: VrPointerWidgetPick,
): VrPointerWidgetPick {
  cache.set(key, pick);
  return pick;
}
