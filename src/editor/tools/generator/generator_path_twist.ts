import * as THREE from 'three';
import type { WidgetScreenElements } from '@/editor/widgets/screen_button/widget_screen_elements.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import { pathEditSelected } from '@/path/edit/path_edit_selection.js';
import {
  pathAssetTwistSize,
  pathAssetTwistView,
  type PathAssetTwistUp,
  type PathAssetTwistView,
} from '@/path/model/path_asset_twist_view.js';

/** Colour of twist lines, coils and handles. */
export const GENERATOR_PATH_TWIST_COLOR = '#e8a33d';

/** The up line of one point, in the world. */
export interface GeneratorPathTwistLine {
  /** Point index. */
  point: number;
  /** World point. */
  from: THREE.Vector3;
  /** World tip of the line. */
  to: THREE.Vector3;
  /** World way the path runs at the point. */
  axis: THREE.Vector3;
}

/**
 * Returns the twist view of a path.
 *
 * @param path Path input.
 * @returns View in the path's own coordinates.
 */
function generatorPathTwistView(path: ModifierStackPath): PathAssetTwistView {
  return pathAssetTwistView(path.path, pathAssetTwistSize(path.path));
}

/**
 * Returns the points whose up lines show: every point of a twisted path, and
 * the selected points of any path, whose lines can be dragged to twist them.
 *
 * @param path Path input.
 * @returns Up lines in the world.
 */
export function generatorPathTwistLines(path: ModifierStackPath): GeneratorPathTwistLine[] {
  const selection = pathEditSelected();
  const mine = selection?.stepId === path.stepId && selection.name === path.name ? selection.points : [];
  if (!path.path.tilts && mine.length === 0) return [];
  const ups = generatorPathTwistView(path).ups;
  const shown = path.path.tilts ? ups : ups.filter((up) => mine.includes(up.point));
  return shown.map((up) => generatorPathTwistWorld(path, up));
}

/**
 * Returns the up lines of the selected points, which twist the path when
 * dragged.
 *
 * @param path Path input.
 * @returns Up lines in the world.
 */
export function generatorPathTwistHandles(path: ModifierStackPath): GeneratorPathTwistLine[] {
  const selection = pathEditSelected();
  if (selection?.stepId !== path.stepId || selection.name !== path.name) return [];
  return generatorPathTwistLines(path).filter((line) => selection.points.includes(line.point));
}

/**
 * Draws a path's twist: up lines, a handle on the tip of each selected point's
 * line, and a coil round each stretch whose twist changes.
 *
 * @param dots Dot elements.
 * @param lines Line elements.
 * @param pane Pane.
 * @param path Path input.
 * @param shown Elements shown this frame.
 */
export function generatorPathTwistDraw(
  dots: WidgetScreenElements,
  lines: WidgetScreenElements,
  pane: EditorViewportPickContext,
  path: ModifierStackPath,
  shown: Set<HTMLElement>,
): void {
  for (const line of generatorPathTwistLines(path))
    shown.add(generatorPathTwistPaint(lines.line(pane, `${path.key}:t${line.point}`, line.from, line.to)));
  for (const handle of generatorPathTwistHandles(path)) {
    const dot = generatorPathTwistPaint(dots.place(pane, `${path.key}:tw${handle.point}`, handle.to));
    dot.dataset['pathTwist'] = String(handle.point);
    dot.style.background = GENERATOR_PATH_TWIST_COLOR;
    shown.add(dot);
  }
  for (const coil of path.path.tilts ? generatorPathTwistView(path).coils : []) {
    const world = coil.points.map((point) => point.clone().applyMatrix4(path.frame));
    world.slice(1).forEach((to, index) => {
      const key = `${path.key}:c${coil.stretch}:${index}`;
      shown.add(generatorPathTwistPaint(lines.line(pane, key, world[index]!, to)));
    });
  }
}

/**
 * Colours a line or dot as part of the twist.
 *
 * @param element Element.
 * @returns The element.
 */
function generatorPathTwistPaint(element: HTMLElement): HTMLElement {
  element.style.borderColor = GENERATOR_PATH_TWIST_COLOR;
  return element;
}

/**
 * Places an up line in the world.
 *
 * @param path Path input.
 * @param up Up line in the path's own coordinates.
 * @returns Up line in the world.
 */
function generatorPathTwistWorld(path: ModifierStackPath, up: PathAssetTwistUp): GeneratorPathTwistLine {
  return {
    point: up.point,
    from: up.from.clone().applyMatrix4(path.frame),
    to: up.to.clone().applyMatrix4(path.frame),
    axis: up.axis.clone().transformDirection(path.frame),
  };
}
