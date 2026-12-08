import * as THREE from 'three';
import { widgetScreenProject } from '@/editor/widgets/screen_button/widget_screen_elements.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import type { PathEditOutcome } from '@/path/edit/path_edit_actions.js';
import { pathAssetStretchSplit } from '@/path/model/path_asset_split.js';
import { generatorPathStretchWalks } from './generator_path_geometry.js';

/** Longest time in milliseconds between the two clicks of a double click. */
const GENERATOR_PATH_DOUBLE_MS = 400;

/**
 * Farthest in pixels the second click of a double click may land from the
 * first.
 */
const GENERATOR_PATH_DOUBLE_PX = 4;

/**
 * Nearest a new point may be to either end of its stretch, as a part of the way
 * along.
 */
const GENERATOR_PATH_INSERT_MARGIN = 0.001;

/** One click on the line of a stretch. */
interface GeneratorPathLineClick {
  /** Key of the path. */
  key: string;
  /** Stretch index. */
  stretch: number;
  /** Client X. */
  x: number;
  /** Client Y. */
  y: number;
  /** Time of the click in milliseconds. */
  at: number;
}

/** Tells a double click on the line of a stretch from two single clicks. */
export class GeneratorPathDoubleClick {
  /** Last click, or null. */
  private last: GeneratorPathLineClick | null = null;

  /**
   * Notes a click on the line of a stretch and returns whether it is the second
   * click of a double click there.
   *
   * @param click Click.
   * @returns True for a double click; the next click then starts afresh.
   */
  clicked(click: GeneratorPathLineClick): boolean {
    const last = this.last;
    const double =
      last !== null &&
      last.key === click.key &&
      last.stretch === click.stretch &&
      click.at - last.at <= GENERATOR_PATH_DOUBLE_MS &&
      Math.hypot(click.x - last.x, click.y - last.y) <= GENERATOR_PATH_DOUBLE_PX;
    this.last = double ? null : click;
    return double;
  }

  /** Forgets the last click. */
  reset(): void {
    this.last = null;
  }
}

/**
 * Returns how far along its stretch a client point lies, by the drawn line
 * nearest to it in a pane.
 *
 * @param path Path.
 * @param stretch Stretch index.
 * @param pane Pane of the click.
 * @param x Client X.
 * @param y Client Y.
 * @returns Part of the way along, from 0 to 1.
 */
export function generatorPathLinePart(
  path: ModifierStackPath,
  stretch: number,
  pane: EditorViewportPickContext,
  x: number,
  y: number,
): number {
  const screen = (generatorPathStretchWalks(path)[stretch] ?? []).map((each) => widgetScreenProject(each, pane));
  const pieces = screen.length - 1;
  let best = { distance: Number.POSITIVE_INFINITY, part: 0.5 };
  for (let index = 0; index < pieces; index++) {
    const [from, to] = [screen[index]!, screen[index + 1]!];
    if (!from.visible || !to.visible) continue;
    const line = new THREE.Line3(new THREE.Vector3(from.x, from.y, 0), new THREE.Vector3(to.x, to.y, 0));
    const along = line.distance() > 0 ? line.closestPointToPointParameter(new THREE.Vector3(x, y, 0), true) : 0;
    const distance = line.at(along, new THREE.Vector3()).distanceTo(new THREE.Vector3(x, y, 0));
    if (distance < best.distance) best = { distance, part: (index + along) / pieces };
  }
  return best.part;
}

/**
 * Adds a point part of the way along a stretch, keeping the shape, and picks
 * it.
 *
 * @param path Path.
 * @param stretch Stretch index.
 * @param part Part of the way along; kept just inside the ends.
 * @returns Outcome, or null when the stretch cannot take another point.
 */
export function generatorPathInsertAt(path: ModifierStackPath, stretch: number, part: number): PathEditOutcome | null {
  const margin = GENERATOR_PATH_INSERT_MARGIN;
  const kept = Math.min(1 - margin, Math.max(margin, Number.isFinite(part) ? part : 0.5));
  const changed = pathAssetStretchSplit(path.path, stretch, kept);
  return changed === path.path ? null : { path: changed, points: [stretch + 1], segments: [] };
}
