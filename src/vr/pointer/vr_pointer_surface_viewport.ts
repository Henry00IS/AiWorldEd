import type * as THREE from 'three';
import type { VrViewportCameraLease } from '@/vr/rig/vr_viewport_camera_lease.js';
import type { VrPointerSurface } from './vr_pointer_driver.js';

/** Attribute the editor puts on its exclusive mouse shield. */
const VR_POINTER_SHIELD_ATTRIBUTE = 'data-editor-exclusive-mouse-shield';

/**
 * Finds the editor's mounted mouse shield (a direct child of the body while a
 * tool holds the mouse).
 *
 * @param doc Document.
 * @returns Shield, or null.
 */
export function vrPointerShieldFind(doc: Document): HTMLElement | null {
  const children = doc.body?.children;
  if (!children) return null;
  for (let index = children.length - 1; index >= 0; index--) {
    const child = children[index];
    if (child instanceof HTMLElement && child.getAttribute(VR_POINTER_SHIELD_ATTRIBUTE) === 'true') return child;
  }
  return null;
}

/**
 * The laser's surface on the borrowed perspective viewport: its content
 * element, the shield of its document, and its camera.
 *
 * @param lease Borrowed viewport camera.
 * @param defer Runs event dispatches right after the headset frame.
 * @returns Surface.
 */
export function vrPointerSurfaceViewport(
  lease: VrViewportCameraLease,
  defer: (run: () => void) => void,
): VrPointerSurface {
  return {
    defer,
    element: () => lease.viewport.getContentElement(),
    shield: () => vrPointerShieldFind(lease.viewport.getContentElement().ownerDocument),
    camera: () => lease.camera(),
    place: (position: THREE.Vector3, quaternion: THREE.Quaternion, fov: number) =>
      lease.place(position, quaternion, fov),
  };
}
