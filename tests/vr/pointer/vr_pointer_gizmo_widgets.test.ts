import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { vrPointerGizmoWidgetFinder, vrPointerPickKeep } from '@/vr/pointer/vr_pointer_gizmo_widgets.js';
import type { GizmoHandle } from '@/transform/gizmo/gizmo_handle.js';
import type { GizmoRaycaster } from '@/transform/gizmo/gizmo_raycaster.js';
import type { GizmoTransform } from '@/transform/gizmo/gizmo_transform.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

/**
 * Builds a gizmo whose raycaster always finds one handle.
 *
 * @param handle Handle found.
 * @returns Tools.
 */
function toolsWith(handle: GizmoHandle): { gizmo: GizmoTransform; raycaster: GizmoRaycaster } {
  const gizmo = { getHandles: () => [handle], getActiveHandle: () => null } as unknown as GizmoTransform;
  const raycaster = { pickHandleOnRay: () => handle } as unknown as GizmoRaycaster;
  return { gizmo, raycaster };
}

describe('VR laser gizmo widgets without per-frame garbage', () => {
  it('keeps a pick per key', () => {
    const cache = new Map<string, { key: unknown; highlight: () => void; isHighlighted: () => boolean }>();
    const pick = { key: 'a', highlight: () => undefined, isHighlighted: () => true };
    expect(vrPointerPickKeep(cache, 'a', pick)).toBe(pick);
    expect(cache.get('a')).toBe(pick);
  });

  it('returns the same pick while the laser rests on one handle', () => {
    const handle = { setHoverColor: () => undefined, isHoveredState: () => false } as unknown as GizmoHandle;
    const tools = toolsWith(handle);
    const view = { getGizmoGroup: () => new THREE.Group(), getCamera: () => new THREE.PerspectiveCamera() };
    const find = vrPointerGizmoWidgetFinder(
      () => tools,
      () => view,
    );
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3(0, 0, -1);
    const first = find(origin, direction);
    expect(first?.key).toBe(handle);
    expect(find(origin, direction)).toBe(first);
  });

  it('hands out the same pair of slots every frame', () => {
    const slots = new VrFeatureFixture().slots;
    expect(slots.both()).toBe(slots.both());
    expect(slots.both().map((slot) => slot.handedness)).toEqual(['left', 'right']);
  });
});
