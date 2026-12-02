import * as THREE from 'three';

/**
 * Wrist outline along its unit length, palm end first: half-width and
 * half-thickness as shares of the wrist half-axes, and height from -0.5 to 0.5.
 * The palm end closes in a flat dome buried in the palm's heel (no open rim, so
 * the hand flows into the wrist without a step), slimmer than the palm's heel
 * at the joint (it slips under the heel without poking through), then rounding
 * out behind it and widening toward the elbow.
 */
const VR_HAND_WRIST_PROFILE: readonly [number, number, number][] = [
  [0.3, 0.26, -0.5],
  [0.56, 0.44, -0.44],
  [0.66, 0.5, -0.34],
  [0.72, 0.55, -0.2],
  [0.78, 0.62, -0.08],
  [0.88, 0.76, 0.06],
  [0.95, 0.9, 0.2],
  [0.98, 0.96, 0.35],
  [1.0, 0.98, 0.5],
];

/**
 * Sleeve outline, hem first: the lining inside the hem, the rolled hem lip,
 * then the loose body widening toward the elbow.
 */
const VR_HAND_SLEEVE_PROFILE: readonly [number, number][] = [
  [1.0, -0.43],
  [1.03, -0.49],
  [1.08, -0.5],
  [1.12, -0.47],
  [1.13, -0.42],
  [1.11, -0.36],
  [1.13, -0.15],
  [1.16, 0.15],
  [1.2, 0.5],
];

/**
 * Upper sleeve outline, elbow first: a rounded cap over the elbow (it also
 * closes the forearm sleeve's open end), the arm widening toward the shoulder,
 * and a closed shoulder end (never seen as an open tube).
 */
const VR_HAND_UPPER_SLEEVE_PROFILE: readonly [number, number][] = [
  [0.02, -0.5],
  [0.8, -0.485],
  [1.25, -0.45],
  [1.45, -0.39],
  [1.5, -0.3],
  [1.52, 0],
  [1.6, 0.4],
  [1.5, 0.47],
  [0.9, 0.497],
  [0.02, 0.5],
];

/** Fold depth of the sleeve fabric (share of its radius). */
const VR_HAND_SLEEVE_FOLD = 0.045;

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
 * Builds the wrist: a unit-length skin surface, oval like a real wrist and flat
 * where it leaves the palm, shaded where it enters the sleeve.
 *
 * @returns Geometry with vertex colors.
 */
export function vrHandWristGeometry(): THREE.BufferGeometry {
  const rows = vrHandProfileResample(
    VR_HAND_WRIST_PROFILE.map(([wide, , height]) => [wide, height]),
    16,
  );
  const geometry = vrHandLathe(rows, 24);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index++) {
    const height = position.getY(index);
    position.setZ(index, position.getZ(index) * vrHandWristFlatten(height));
    const deep = THREE.MathUtils.smoothstep(height, -0.1, 0.25);
    colors.fill(1 - (1 - VR_HAND_WRIST_SHADE) * deep, index * 3, index * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Thickness over width of the wrist outline at a height (the oval's
 * flattening), interpolated between outline points.
 *
 * @param height Height along the unit wrist.
 * @returns Ratio.
 */
export function vrHandWristFlatten(height: number): number {
  const profile = VR_HAND_WRIST_PROFILE;
  for (let index = 1; index < profile.length; index++) {
    const [wideB, thickB, heightB] = profile[index] ?? [1, 1, 0.5];
    const [wideA, thickA, heightA] = profile[index - 1] ?? [1, 1, -0.5];
    if (height > heightB && index < profile.length - 1) continue;
    const t = THREE.MathUtils.clamp((height - heightA) / (heightB - heightA), 0, 1);
    return THREE.MathUtils.lerp(thickA / wideA, thickB / wideB, t);
  }
  return 1;
}

/**
 * Resamples an outline into evenly spread smooth rows (a turned surface gets
 * one ring per outline point, so folds and curves need more of them).
 *
 * @param profile Outline points (radius, height).
 * @param rows Ring count.
 * @returns Smooth outline.
 */
export function vrHandProfileResample(profile: readonly [number, number][], rows: number): [number, number][] {
  const curve = new THREE.SplineCurve(profile.map(([radius, height]) => new THREE.Vector2(radius, height)));
  return curve.getSpacedPoints(rows - 1).map((point) => [point.x, point.y]);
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
  const geometry = vrHandLathe(vrHandProfileResample(VR_HAND_SLEEVE_PROFILE, 26), 40);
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
  const lining = 1 - THREE.MathUtils.smoothstep(radius, 1.01, 1.09);
  const valley = Math.max(0, -fold) * 0.5;
  return Math.max(VR_HAND_SLEEVE_SHADE, 1 - lining * (1 - VR_HAND_SLEEVE_SHADE) - valley);
}

/**
 * Builds the upper sleeve from the elbow to the shoulder: closed and rounded at
 * the elbow, with softer folds than the forearm sleeve.
 *
 * @returns Geometry with vertex colors and normals.
 */
export function vrHandUpperSleeveGeometry(): THREE.BufferGeometry {
  const geometry = vrHandLathe(vrHandProfileResample(VR_HAND_UPPER_SLEEVE_PROFILE, 22), 40);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index);
    const z = position.getZ(index);
    const fold = 0.5 * vrHandSleeveFold(Math.atan2(z, x), position.getY(index));
    const scale = 1 + VR_HAND_SLEEVE_FOLD * fold;
    position.setXYZ(index, x * scale, position.getY(index), z * scale);
    colors.fill(1 - Math.max(0, -fold) * 0.5, index * 3, index * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
