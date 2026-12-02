import * as THREE from 'three';
import { widgetScreenProject } from '@/editor/widgets/screen_button/widget_screen_elements.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import type { GeneratorPathCoilWorld } from './generator_path_coil_layer.js';

/** Smallest radius in pixels a coil is drawn with, so its loops stay readable. */
export const GENERATOR_PATH_COIL_MIN_RADIUS_PX = 5;

/** Samples of a coil looked at when finding a place in view for its label. */
const GENERATOR_PATH_COIL_PROBES = 24;

/** Where a coil sits on screen in one pane. */
export interface GeneratorPathCoilScreen {
  /** Index of a sample whose path point is in view. */
  index: number;
  /** Client point of that sample's path point. */
  x: number;
  /** Client point of that sample's path point. */
  y: number;
  /** Radius of the coil there in pixels, before any widening. */
  radius: number;
  /** Length in pixels between the coil's ends. */
  span: number;
  /** Unit way across the path on screen, pointing up the screen. */
  up: [number, number];
}

/**
 * Measures a coil on screen at a sample in view, the middle one first.
 *
 * @param pane Pane.
 * @param coil Coil in the world.
 * @returns Measures, or null when no sample of its path is in view.
 */
export function generatorPathCoilScreen(
  pane: EditorViewportPickContext,
  coil: GeneratorPathCoilWorld,
): GeneratorPathCoilScreen | null {
  const index = generatorPathCoilInView(pane, coil);
  if (index === null) return null;
  const centre = widgetScreenProject(coil.centres[index]!, pane);
  const first = widgetScreenProject(coil.centres[0]!, pane);
  const last = widgetScreenProject(coil.centres.at(-1)!, pane);
  return {
    index,
    x: centre.x,
    y: centre.y,
    radius: generatorPathCoilRadius(pane, coil, index, centre),
    span: Math.hypot(last.x - first.x, last.y - first.y),
    up: generatorPathCoilUp(pane, coil, index),
  };
}

/**
 * Returns a coil widened about its path to the smallest readable radius, or the
 * coil itself when it is already as wide.
 *
 * @param coil Coil in the world.
 * @param radius Its radius in pixels.
 * @returns Coil to draw.
 */
export function generatorPathCoilWiden(coil: GeneratorPathCoilWorld, radius: number): GeneratorPathCoilWorld {
  if (!(radius > 0) || radius >= GENERATOR_PATH_COIL_MIN_RADIUS_PX) return coil;
  const scale = GENERATOR_PATH_COIL_MIN_RADIUS_PX / radius;
  const points = coil.points.map((point, index) => {
    const centre = coil.centres[index]!;
    return point.clone().sub(centre).multiplyScalar(scale).add(centre);
  });
  return { points, centres: coil.centres };
}

/**
 * Returns the sample nearest the middle whose path point is in view.
 *
 * @param pane Pane.
 * @param coil Coil in the world.
 * @returns Sample index, or null.
 */
function generatorPathCoilInView(pane: EditorViewportPickContext, coil: GeneratorPathCoilWorld): number | null {
  const count = coil.centres.length;
  const middle = Math.floor(count / 2);
  const stride = Math.max(1, Math.floor(count / GENERATOR_PATH_COIL_PROBES));
  for (let away = 0; away <= middle + stride; away += stride)
    for (const index of [middle - away, middle + away])
      if (index >= 0 && index < count && widgetScreenProject(coil.centres[index]!, pane).visible) return index;
  return null;
}

/**
 * Returns the radius in pixels of a coil at a sample, measured across the view
 * so a coil seen edge on is as wide as one seen face on.
 *
 * @param pane Pane.
 * @param coil Coil in the world.
 * @param index Sample index.
 * @param centre Client point of the sample's path point.
 * @param centre.x Client X.
 * @param centre.y Client Y.
 * @returns Radius in pixels.
 */
function generatorPathCoilRadius(
  pane: EditorViewportPickContext,
  coil: GeneratorPathCoilWorld,
  index: number,
  centre: { x: number; y: number },
): number {
  const world = coil.points[index]!.distanceTo(coil.centres[index]!);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(pane.camera.getWorldQuaternion(new THREE.Quaternion()));
  const edge = widgetScreenProject(right.multiplyScalar(world).add(coil.centres[index]!), pane);
  const radius = Math.hypot(edge.x - centre.x, edge.y - centre.y);
  return Number.isFinite(radius) ? radius : 0;
}

/**
 * Returns the unit way across a path on screen at a sample, toward the top of
 * the screen; straight up where the path runs into the screen.
 *
 * @param pane Pane.
 * @param coil Coil in the world.
 * @param index Sample index.
 * @returns Unit client way.
 */
function generatorPathCoilUp(
  pane: EditorViewportPickContext,
  coil: GeneratorPathCoilWorld,
  index: number,
): [number, number] {
  const before = widgetScreenProject(coil.centres[Math.max(0, index - 1)]!, pane);
  const after = widgetScreenProject(coil.centres[Math.min(coil.centres.length - 1, index + 1)]!, pane);
  const [dx, dy] = [after.x - before.x, after.y - before.y];
  const length = Math.hypot(dx, dy);
  if (!(length > 0.5)) return [0, -1];
  const across: [number, number] = [-dy / length, dx / length];
  return across[1] > 0 ? [-across[0], -across[1]] : across;
}
