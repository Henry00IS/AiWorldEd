import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { NotificationGlobal } from '@/audio/notification/notification_global.js';
import { GizmoHandle } from '@/transform/gizmo/gizmo_handle.js';
import { GizmoAxis } from '@/types/transform_mode.js';
import type { GizmoTransform } from '@/transform/gizmo/gizmo_transform.js';
import { vrPointerCursorPick, vrPointerGizmoHandlePick } from '@/vr/pointer/vr_pointer_gizmo_widgets.js';
import { VrPointerWidgetHover, type VrPointerWidgetPick } from '@/vr/pointer/vr_pointer_widgets.js';

/**
 * Builds a pick with a key.
 *
 * @param key Identity.
 * @returns Pick with a spied highlight.
 */
function pick(key: string): VrPointerWidgetPick & { highlight: ReturnType<typeof vi.fn<(isOn: boolean) => void>> } {
  return { key, highlight: vi.fn<(isOn: boolean) => void>(), isHighlighted: () => true };
}

describe('VrPointerWidgetHover', () => {
  it('moves the highlight from widget to widget and reports only the entering frame', () => {
    const a = pick('a');
    const b = pick('b');
    let next: VrPointerWidgetPick | null = a;
    const hover = new VrPointerWidgetHover(() => next);
    const ray = new THREE.Vector3();
    expect(hover.update(ray, ray)).toBe('entered');
    expect(hover.update(ray, ray)).toBe('over');
    next = b;
    expect(hover.update(ray, ray)).toBe('entered');
    expect(a.highlight.mock.calls).toEqual([[true], [false]]);
    next = null;
    expect(hover.update(ray, ray)).toBe('none');
    expect(hover.isOver()).toBe(false);
    expect(b.highlight.mock.calls).toEqual([[true], [false]]);
    expect(new VrPointerWidgetHover(null).update(ray, ray)).toBe('none');
  });

  it('lights a gizmo handle with its hover color but never unlights the handle being dragged', () => {
    const handle = new GizmoHandle(
      GizmoAxis.X,
      0xff0000,
      new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()),
    );
    let active: GizmoHandle | null = null;
    const gizmo = { getActiveHandle: () => active } as unknown as GizmoTransform;
    const widget = vrPointerGizmoHandlePick(gizmo, handle);
    widget.highlight(true);
    expect(widget.isHighlighted()).toBe(true);
    active = handle;
    widget.highlight(false);
    expect(handle.isHoveredState()).toBe(true);
    active = null;
    widget.highlight(false);
    expect(handle.isHoveredState()).toBe(false);
    expect(vrPointerCursorPick('ew-resize').key).toBe(vrPointerCursorPick('ew-resize').key);
  });

  it('tells snap listeners about every snapped step, with or without audio, until they stop', () => {
    const listener = vi.fn();
    const stop = NotificationGlobal.snapStepListen(listener);
    NotificationGlobal.onSelectionMovedWithSnapping(0.5);
    NotificationGlobal.onSelectionRotatedWithSnapping(0.1);
    NotificationGlobal.onSelectionScaledWithSnapping(1);
    NotificationGlobal.onSelectionResizedWithSnapping(1);
    stop();
    NotificationGlobal.onSelectionMovedWithSnapping(0.5);
    expect(listener).toHaveBeenCalledTimes(4);
  });
});
