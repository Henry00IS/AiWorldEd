import * as THREE from 'three';
import type { SolidBrush } from '@/solid/brush/solid_brush.js';
import { DEFAULT_CHECKER_TEXTURE_ID } from '@/texture/library/texture_id.js';
import type { FaceSurfaceDescription } from '@/texture/uv_matrix/face_surface_description.js';
import { textureUvProjectFitMapped, textureUvProjectSpherePoint } from './texture_uv_project_radial.js';
import { textureUvProjectPeriod, textureUvProjectSeamCorners } from './texture_uv_project_seam.js';
import {
  textureUvProjectWrapMatrix,
  textureUvProjectWrapSpace,
  textureUvProjectWrapWhole,
} from './texture_uv_project_wrap.js';
import type { SurfaceUvMatrix } from '@/texture/uv_matrix/surface_uv_matrix.js';

/** Metres of one texture repeat, the same default as Project Sphere UVs. */
export const TEXTURE_UV_PROJECT_SPHERE_SIZE = 1;

/** Upright axis, the same default as Project Sphere UVs. */
export const TEXTURE_UV_PROJECT_SPHERE_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Gives every face of a brush spherical texture coordinates: the same mapping
 * as Project Sphere UVs with Size, Axis and Center at their defaults, including
 * whole-tile wraps, a continuous U on faces that cross the wrap, and the
 * average U of the other corners on a pole.
 *
 * @param brush Brush whose faces are mapped.
 * @param axis Unit pole axis; the upright axis when omitted.
 * @param center Sphere center; the average of the corners when omitted.
 * @param size Metres of one texture repeat; 1 when omitted.
 * @returns Surface per face, in face order.
 */
export function textureUvProjectSphereSurfaces(
  brush: SolidBrush,
  axis: THREE.Vector3 = TEXTURE_UV_PROJECT_SPHERE_AXIS,
  center?: THREE.Vector3,
  size: number = TEXTURE_UV_PROJECT_SPHERE_SIZE,
): FaceSurfaceDescription[] {
  const corners = brush.faces.map((face) => brush.getFaceVertices(face));
  const middle = center ?? textureUvProjectSphereMiddle(brush.vertices);
  return textureUvProjectSphereFaces(corners, axis, middle, size).map(textureUvProjectSphereSurface);
}

/**
 * Projects faces from a sphere and fits a planar matrix to each, unwrapping the
 * wrap and filling poles.
 *
 * @param faces Face corners in order.
 * @param axis Unit pole axis.
 * @param center Sphere center.
 * @param size Metres of one texture repeat.
 * @returns Fitted matrix of each face, or null when it has too few corners.
 */
export function textureUvProjectSphereFaces(
  faces: readonly (readonly THREE.Vector3[])[],
  axis: THREE.Vector3,
  center: THREE.Vector3,
  size: number,
): (SurfaceUvMatrix | null)[] {
  const whole = textureUvProjectSphereWhole(faces, axis, center, size);
  const project = (point: THREE.Vector3) => textureUvProjectSpherePoint(point, axis, center, whole.size, whole.radius);
  const period = textureUvProjectPeriod(whole.size, whole.radius);
  return faces.map((corners) =>
    textureUvProjectFitMapped(corners, textureUvProjectSeamCorners(corners, project, period, axis, center)),
  );
}

/**
 * Average of corners, used when no center is given, so a ring's middle lies on
 * its axis even when the ring has an odd number of corners.
 *
 * @param points Corners.
 * @returns Middle.
 */
export function textureUvProjectSphereMiddle(points: readonly THREE.Vector3[]): THREE.Vector3 {
  const sum = points.reduce((total, point) => total.add(point), new THREE.Vector3());
  return sum.divideScalar(Math.max(1, points.length));
}

/**
 * Whole-tile size and widest radius of a set of faces around an axis.
 *
 * @param faces Face corners.
 * @param axis Unit pole axis.
 * @param center Sphere center.
 * @param size Metres of one texture repeat as asked.
 * @returns Whole-repeat size and the widest radius, both in metres.
 */
function textureUvProjectSphereWhole(
  faces: readonly (readonly THREE.Vector3[])[],
  axis: THREE.Vector3,
  center: THREE.Vector3,
  size: number,
): { size: number; radius: number } {
  const points = faces.flat().map((point) => point.clone());
  const space = textureUvProjectWrapSpace([{ points }], textureUvProjectWrapMatrix(axis, center, size));
  return textureUvProjectWrapWhole(space, size);
}

/**
 * Builds a face surface from a fitted matrix.
 *
 * @param uv Fitted matrix, or null when the face cannot be mapped.
 * @returns Surface.
 */
function textureUvProjectSphereSurface(uv: SurfaceUvMatrix | null): FaceSurfaceDescription {
  if (!uv) throw new Error('Sphere UVs need a face with at least three corners');
  return { textureId: DEFAULT_CHECKER_TEXTURE_ID, uv };
}
