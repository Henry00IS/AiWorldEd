import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * The toolgun's shape, merged into one geometry per material (three draw
 * calls).
 */
export interface VrToolgunGeometry {
  /** Receiver, handle and barrel shroud (dark gunmetal). */
  body: THREE.BufferGeometry;
  /** Rails, rings, trigger and guard (accent). */
  trim: THREE.BufferGeometry;
  /** Emitter tip and the side light strips (glowing). */
  glow: THREE.BufferGeometry;
}

/**
 * Side profile of the receiver as (z, y) points: tall rear block, sloped deck,
 * slim nose.
 */
const VR_TOOLGUN_RECEIVER: readonly (readonly [number, number])[] = [
  [0.055, 0.02],
  [0.055, 0.07],
  [0.045, 0.08],
  [0.0, 0.08],
  [-0.03, 0.066],
  [-0.115, 0.066],
  [-0.125, 0.056],
  [-0.125, 0.03],
  [-0.06, 0.024],
  [-0.03, 0.016],
  [0.02, 0.016],
];

/** Side profile of the grip, raked back like a pistol's. */
const VR_TOOLGUN_GRIP: readonly (readonly [number, number])[] = [
  [0.028, 0.02],
  [-0.014, 0.02],
  [-0.018, -0.01],
  [-0.008, -0.062],
  [0.004, -0.072],
  [0.03, -0.068],
  [0.034, -0.05],
  [0.024, -0.01],
];

/**
 * Extrudes a side profile across the gun (X), with soft bevelled edges.
 *
 * @param profile (z, y) points.
 * @param width Width across the gun.
 * @param bevel Bevel size.
 * @returns Non-indexed geometry.
 */
function vrToolgunExtrude(
  profile: readonly (readonly [number, number])[],
  width: number,
  bevel: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
  const depth = width - bevel * 2;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

/**
 * A cylinder along the barrel axis (-Z).
 *
 * @param radius Radius.
 * @param length Length.
 * @param z Center along Z.
 * @param y Axis height.
 * @param segments Radial segments.
 * @returns Non-indexed geometry.
 */
function vrToolgunTube(radius: number, length: number, z: number, y: number, segments = 16): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radius, radius, length, segments)
    .rotateX(Math.PI / 2)
    .translate(0, y, z)
    .toNonIndexed();
}

/**
 * A box at a position, optionally pitched about X.
 *
 * @param size Width, height, length.
 * @param at Center.
 * @param pitch Rotation about X (radians).
 * @returns Non-indexed geometry.
 */
function vrToolgunBox(
  size: readonly [number, number, number],
  at: readonly [number, number, number],
  pitch = 0,
): THREE.BufferGeometry {
  return new THREE.BoxGeometry(...size)
    .rotateX(pitch)
    .translate(...at)
    .toNonIndexed();
}

/**
 * Merges parts into one geometry and frees the parts.
 *
 * @param parts Non-indexed parts.
 * @returns Merged geometry.
 */
function vrToolgunMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts) ?? new THREE.BufferGeometry();
  parts.forEach((part) => part.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds the gunmetal parts: receiver, grip, barrel shroud, sight and the
 * screen mount on the back.
 *
 * @returns Merged geometry.
 */
function vrToolgunBodyBuild(): THREE.BufferGeometry {
  return vrToolgunMerge([
    vrToolgunExtrude(VR_TOOLGUN_RECEIVER, 0.036, 0.004),
    vrToolgunExtrude(VR_TOOLGUN_GRIP, 0.03, 0.005),
    vrToolgunTube(0.012, 0.07, -0.16, 0.046),
    vrToolgunTube(0.016, 0.012, -0.2, 0.046),
    vrToolgunBox([0.018, 0.014, 0.05], [0, 0.073, -0.075]),
    vrToolgunBox([0.03, 0.03, 0.012], [0, 0.047, 0.058]),
  ]);
}

/**
 * Builds the accent parts: sight stripe, barrel rings, trigger and guard.
 *
 * @returns Merged geometry.
 */
function vrToolgunTrimBuild(): THREE.BufferGeometry {
  const guard = new THREE.TorusGeometry(0.017, 0.0025, 6, 12, Math.PI)
    .rotateY(Math.PI / 2)
    .rotateX(Math.PI)
    .translate(0, 0.016, -0.034)
    .toNonIndexed();
  return vrToolgunMerge([
    vrToolgunBox([0.02, 0.003, 0.052], [0, 0.0815, -0.075]),
    vrToolgunTube(0.0145, 0.006, -0.135, 0.046),
    vrToolgunTube(0.0145, 0.006, -0.155, 0.046),
    vrToolgunTube(0.0145, 0.006, -0.175, 0.046),
    vrToolgunBox([0.006, 0.02, 0.007], [0, 0.006, -0.03], 0.35),
    guard,
  ]);
}

/**
 * Builds the glowing parts: emitter tip and two side strips.
 *
 * @returns Merged geometry.
 */
function vrToolgunGlowBuild(): THREE.BufferGeometry {
  return vrToolgunMerge([
    vrToolgunTube(0.008, 0.006, -0.209, 0.046, 12),
    vrToolgunBox([0.0385, 0.003, 0.07], [0, 0.05, -0.075]),
  ]);
}

/**
 * Builds the toolgun's geometry: a Garry's Mod style tool pistol, about 26 cm
 * long, origin in the middle of the grip, aiming down -Z.
 *
 * @returns One geometry per material.
 */
export function vrToolgunGeometryBuild(): VrToolgunGeometry {
  return { body: vrToolgunBodyBuild(), trim: vrToolgunTrimBuild(), glow: vrToolgunGlowBuild() };
}
