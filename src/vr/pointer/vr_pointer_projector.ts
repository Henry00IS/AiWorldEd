import * as THREE from 'three';

/** A screen point in client (CSS pixel) coordinates. */
export interface VrPointerClientPoint {
  x: number;
  y: number;
}

/** The part of a DOMRect the projection uses. */
export interface VrPointerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Projects a world point through a camera onto an element's client rectangle,
 * the way a mouse over that viewport would point at it.
 *
 * @param camera Viewport camera (matrices current).
 * @param rect Viewport element's client rectangle.
 * @param point World point.
 * @param scratch Reused vector.
 * @param target Destination.
 * @returns True when the point lies in front of the camera.
 */
export function vrPointerProject(
  camera: THREE.PerspectiveCamera,
  rect: VrPointerRect,
  point: THREE.Vector3,
  scratch: THREE.Vector3,
  target: VrPointerClientPoint,
): boolean {
  scratch.copy(point).applyMatrix4(camera.matrixWorldInverse);
  if (scratch.z >= -camera.near) return false;
  scratch.applyMatrix4(camera.projectionMatrix);
  target.x = rect.left + ((scratch.x + 1) / 2) * rect.width;
  target.y = rect.top + ((1 - scratch.y) / 2) * rect.height;
  return true;
}

/**
 * Returns the center of a rectangle (where a camera's own forward ray lands).
 *
 * @param rect Rectangle.
 * @param target Destination.
 * @returns The target.
 */
export function vrPointerRectCenter(rect: VrPointerRect, target: VrPointerClientPoint): VrPointerClientPoint {
  target.x = rect.left + rect.width / 2;
  target.y = rect.top + rect.height / 2;
  return target;
}
