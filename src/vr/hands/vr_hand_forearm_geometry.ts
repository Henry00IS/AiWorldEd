import * as THREE from 'three';

/**
 * Wrist outline along its unit length, palm end first (radius as a share of the
 * wrist half-axes, height from -0.5 to 0.5): the heel of the hand, the narrow
 * wrist just behind the joint, then the forearm widening toward the elbow.
 */
const VR_HAND_WRIST_PROFILE: readonly [number, number][] = [
  [1.1, -0.5],
  [1.0, -0.3],
  [0.93, -0.08],
  [0.95, 0.1],
  [1.02, 0.3],
  [1.1, 0.5],
];

/**
 * Sleeve outline, hem first: the lining inside the hem, the rolled hem lip,
 * then the loose body widening toward the elbow.
 */
const VR_HAND_SLEEVE_PROFILE: readonly [number, number][] = [
  [1.04, -0.43],
  [1.07, -0.49],
  [1.14, -0.5],
  [1.2, -0.47],
  [1.22, -0.41],
  [1.2, -0.35],
  [1.24, -0.15],
  [1.31, 0.15],
  [1.4, 0.5],
];

/** Fold depth of the sleeve fabric (share of its radius). */
const VR_HAND_SLEEVE_FOLD = 0.07;

/** Darkest shade of the lining and fold valleys (ambient occlusion). */
const VR_HAND_SLEEVE_SHADE = 0.55;

/** Shade of the skin where the wrist disappears into the sleeve. */
const VR_HAND_WRIST_SHADE = 0.72;

/**
 * Builds a turned surface from an outline (radius, height) around +Y.
 *
 * @param profile Outline points.
 * @param segments Points around.
 * @returns Geometry.
 */
function vrHandLathe(profile: readonly [number, number][], segments: number): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    profile.map(([radius, height]) => new THREE.Vector2(radius, height)),
    segments,
  );
}

/**
 * Builds the wrist: a unit-length turned skin surface narrowest just behind the
 * joint, shaded where it enters the sleeve.
 *
 * @returns Geometry with vertex colors.
 */
export function vrHandWristGeometry(): THREE.BufferGeometry {
  const geometry = vrHandLathe(VR_HAND_WRIST_PROFILE, 20);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index++) {
    const deep = THREE.MathUtils.smoothstep(position.getY(index), 0.1, 0.5);
    colors.fill(1 - (1 - VR_HAND_WRIST_SHADE) * deep, index * 3, index * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Fold of the sleeve fabric at a point: two crossing waves, deepest behind the
 * hem where the cloth bunches.
 *
 * @param angle Angle around the arm.
 * @param height Height along the unit sleeve.
 * @returns Radius change as a share (about -1 to 1).
 */
export function vrHandSleeveFold(angle: number, height: number): number {
  const bunch = 1 - THREE.MathUtils.smoothstep(height, -0.1, 0.5) * 0.6;
  const hem = THREE.MathUtils.smoothstep(height, -0.42, -0.3);
  return (0.65 * Math.sin(5 * angle + 4 * height) + 0.35 * Math.sin(9 * angle - 7 * height)) * bunch * hem;
}

/**
 * Builds the sleeve: a loose turned cloth surface with a rolled hem, a lining
 * and folds, shaded inside and in the fold valleys.
 *
 * @returns Geometry with vertex colors and normals.
 */
export function vrHandSleeveGeometry(): THREE.BufferGeometry {
  const geometry = vrHandLathe(VR_HAND_SLEEVE_PROFILE, 28);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index);
    const z = position.getZ(index);
    const fold = vrHandSleeveFold(Math.atan2(z, x), position.getY(index));
    const scale = 1 + VR_HAND_SLEEVE_FOLD * fold;
    position.setXYZ(index, x * scale, position.getY(index), z * scale);
    colors.fill(vrHandSleeveShade(Math.hypot(x, z), fold), index * 3, index * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Shade of a sleeve point: dark on the lining, darker in fold valleys.
 *
 * @param radius Unfolded radius.
 * @param fold Fold at the point.
 * @returns Shade from the darkest shade to 1.
 */
function vrHandSleeveShade(radius: number, fold: number): number {
  const lining = 1 - THREE.MathUtils.smoothstep(radius, 1.05, 1.15);
  const valley = Math.max(0, -fold) * 0.5;
  return Math.max(VR_HAND_SLEEVE_SHADE, 1 - lining * (1 - VR_HAND_SLEEVE_SHADE) - valley);
}
