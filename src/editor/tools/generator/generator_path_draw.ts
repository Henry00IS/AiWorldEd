import * as THREE from 'three';
import { widgetScreenProject } from '@/editor/widgets/screen_button/widget_screen_elements.js';
import type {
  WidgetScreenCanvas,
  WidgetScreenDotLook,
  WidgetScreenLineLook,
} from '@/editor/widgets/screen_button/widget_screen_canvas.js';
import { widgetScreenClipPolyline } from '@/editor/widgets/screen_button/widget_screen_clip.js';
import { widgetScreenRect } from '@/editor/widgets/screen_button/widget_screen_rect.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import { pathAssetHandles, pathAssetStretchEnds, type PathAssetHandle } from '@/path/model/path_asset_edit.js';
import { pathEditSelected, type PathEditSelection } from '@/path/edit/path_edit_selection.js';
import { ThemeCss } from '@/ui/theme/theme_ui_css_variables.js';
import type { GeneratorEditHost } from './generator_edit_host.js';
import { generatorPathPointsWorld, generatorPathStretchWalks, generatorPathWorld } from './generator_path_geometry.js';
import { generatorPathTwistHandles } from './generator_path_twist.js';

/** Pointer distance in pixels that still grabs a point or handle. */
const GENERATOR_PATH_GRAB_PX = 8;

/** Pointer distance in pixels from a stretch's line that still picks it. */
const GENERATOR_PATH_LINE_PX = 5;

/** A point, handle or stretch under the pointer. */
export interface GeneratorPathTarget {
  /** Path it belongs to. */
  path: ModifierStackPath;
  /**
   * What was hit: a point, a handle of a stretch, a stretch's line, or the tip
   * of a selected point's up line, which twists it.
   */
  kind: 'point' | 'handle' | 'segment' | 'twist';
  /** Point index, or the stretch of a handle or line. */
  point: number;
  /** Handle, or null for a point or a line. */
  handle: PathAssetHandle | null;
  /** World point of the point or handle, or of the hit on the line. */
  anchor: THREE.Vector3;
  /** Pane it was hit in. */
  pane: EditorViewportPickContext;
}

/**
 * Returns the selection when it belongs to a path of the edited object.
 *
 * @param host Edit host.
 * @returns Path and selection, or null.
 */
export function generatorPathPicked(
  host: GeneratorEditHost,
): { path: ModifierStackPath; selection: PathEditSelection } | null {
  const selection = pathEditSelected();
  const path = host.paths().find((each) => each.stepId === selection?.stepId && each.name === selection.name);
  return path && selection ? { path, selection } : null;
}

/**
 * Returns the stretches whose handles show: the selected stretches and those
 * leaving selected points.
 *
 * @param path Path.
 * @param selection Selection of the path, or null.
 * @returns Stretch indices.
 */
function generatorPathHandleStretches(path: ModifierStackPath, selection: PathEditSelection | null): number[] {
  const all = [...(selection?.segments ?? []), ...(selection?.points ?? [])];
  return [...new Set(all)].filter((index) => index < path.path.segments.length);
}

/**
 * Returns the selection of one path, or null.
 *
 * @param path Path.
 * @returns Selection, or null when another path or nothing is selected.
 */
function generatorPathSelectionOf(path: ModifierStackPath): PathEditSelection | null {
  const selection = pathEditSelected();
  return selection?.stepId === path.stepId && selection.name === path.name ? selection : null;
}

/** Canvas layers a path is drawn on: lines below, dots above. */
export interface GeneratorPathLayers {
  /** Dots of points and handles. */
  dots: WidgetScreenCanvas;
  /** Lines of stretches and handles. */
  lines: WidgetScreenCanvas;
}

/** Width in pixels of a stretch's line, and of a selected one. */
const GENERATOR_PATH_LINE_WIDTH = { normal: 2, selected: 4 };

/**
 * Draws a path in a pane: the line of each stretch, thicker when selected, a
 * dot per point, filled when selected, and the handles of the shown stretches.
 *
 * @param layers Canvas layers.
 * @param pane Pane.
 * @param path Path input.
 */
export function generatorPathDraw(
  layers: GeneratorPathLayers,
  pane: EditorViewportPickContext,
  path: ModifierStackPath,
): void {
  const selection = generatorPathSelectionOf(path);
  const picked = new Set(selection?.points ?? []);
  const stretches = new Set(selection?.segments ?? []);
  generatorPathStretchWalks(path).forEach((walk, stretch) => {
    const selected = stretches.has(stretch);
    const look = generatorPathLineLook('line', stretch, selected);
    for (const segment of widgetScreenClipPolyline(walk, pane)) layers.lines.segment(pane, segment, look);
  });
  generatorPathPointsWorld(path).forEach((world, index) =>
    layers.dots.dot(pane, world, generatorPathDotLook('point', index, picked.has(index))),
  );
  for (const stretch of generatorPathHandleStretches(path, selection))
    generatorPathHandlesDraw(layers, pane, path, stretch);
}

/**
 * Returns the look of a line of a path.
 *
 * @param role What it is: a stretch's line or a handle's.
 * @param index Stretch index.
 * @param selected Whether its stretch is selected.
 * @returns Look.
 */
function generatorPathLineLook(role: string, index: number, selected: boolean): WidgetScreenLineLook {
  const width = selected ? GENERATOR_PATH_LINE_WIDTH.selected : GENERATOR_PATH_LINE_WIDTH.normal;
  return { width, color: ThemeCss.accentColor, tag: { role, index, selected } };
}

/**
 * Returns the look of a point's dot, round and filled when selected, or of a
 * handle's, square with rounded corners.
 *
 * @param role Point, or the handle's name.
 * @param index Point or stretch index.
 * @param selected Whether it is selected.
 * @returns Look.
 */
function generatorPathDotLook(role: string, index: number, selected: boolean): WidgetScreenDotLook {
  const point = role === 'point';
  return {
    size: GENERATOR_PATH_DOT_PX,
    radius: point ? GENERATOR_PATH_DOT_PX / 2 : 2,
    diamond: false,
    edge: ThemeCss.accentColor,
    fill: selected ? ThemeCss.accentColor : '',
    tag: { role, index, selected },
  };
}

/** Width and height of a point or handle dot in pixels. */
const GENERATOR_PATH_DOT_PX = 10;

/**
 * Draws the handles of a stretch, each with a line to the points it bends.
 *
 * @param layers Canvas layers.
 * @param pane Pane.
 * @param path Path input.
 * @param stretch Stretch index.
 */
function generatorPathHandlesDraw(
  layers: GeneratorPathLayers,
  pane: EditorViewportPickContext,
  path: ModifierStackPath,
  stretch: number,
): void {
  const [start, end] = pathAssetStretchEnds(path.path, stretch).map((each) => generatorPathWorld(path, each));
  for (const { handle, point } of pathAssetHandles(path.path, stretch)) {
    const world = generatorPathWorld(path, point);
    const ends = handle === 'control' ? [start!, end!] : [handle === 'out' ? start! : end!];
    for (const each of ends)
      layers.lines.line(pane, each, world, generatorPathLineLook(`${handle}Line`, stretch, false));
    layers.dots.dot(pane, world, generatorPathDotLook(handle, stretch, false));
  }
}

/**
 * Finds the point or shown handle nearest a client point within grabbing
 * distance, or else the stretch whose line runs nearest it.
 *
 * @param host Edit host.
 * @param x Client X.
 * @param y Client Y.
 * @param lines Whether a stretch's line counts, true by default.
 * @returns Target, or null.
 */
export function generatorPathHit(
  host: GeneratorEditHost,
  x: number,
  y: number,
  lines = true,
): GeneratorPathTarget | null {
  let best: { target: GeneratorPathTarget; distance: number } | null = null;
  for (const pane of generatorPathPanesAt(host, x, y)) {
    for (const target of generatorPathTargets(host.paths(), pane)) {
      const screen = widgetScreenProject(target.anchor, pane);
      const distance = Math.hypot(screen.x - x, screen.y - y);
      if (screen.visible && distance <= GENERATOR_PATH_GRAB_PX && (!best || distance < best.distance))
        best = { target, distance };
    }
  }
  if (best) return { ...best.target, anchor: best.target.anchor.clone() };
  return lines ? generatorPathLineHit(host, x, y) : null;
}

/**
 * Lists the shown handles of a path that can be grabbed in a pane.
 *
 * @param path Path input.
 * @param pane Pane.
 * @returns Targets.
 */
function generatorPathHandleTargets(path: ModifierStackPath, pane: EditorViewportPickContext): GeneratorPathTarget[] {
  return generatorPathHandleStretches(path, generatorPathSelectionOf(path)).flatMap((stretch) =>
    pathAssetHandles(path.path, stretch).map(({ handle, point }) => ({
      path,
      kind: 'handle' as const,
      point: stretch,
      handle,
      anchor: generatorPathWorld(path, point),
      pane,
    })),
  );
}

/**
 * Lists what can be grabbed in a pane: the shown handles, then every point.
 *
 * @param paths Path inputs.
 * @param pane Pane.
 * @returns Targets.
 */
function generatorPathTargets(
  paths: readonly ModifierStackPath[],
  pane: EditorViewportPickContext,
): GeneratorPathTarget[] {
  return paths.flatMap((path) => {
    const handles = generatorPathHandleTargets(path, pane);
    const points = generatorPathPointsWorld(path).map((anchor, index) => ({
      path,
      kind: 'point' as const,
      point: index,
      handle: null,
      anchor,
      pane,
    }));
    const twists = generatorPathTwistHandles(path).map((line) => ({
      path,
      kind: 'twist' as const,
      point: line.point,
      handle: null,
      anchor: line.to,
      pane,
    }));
    return [...twists, ...handles, ...points];
  });
}

/**
 * Finds the stretch whose drawn line runs nearest a client point, within
 * picking distance.
 *
 * @param host Edit host.
 * @param x Client X.
 * @param y Client Y.
 * @returns Stretch target, or null.
 */
function generatorPathLineHit(host: GeneratorEditHost, x: number, y: number): GeneratorPathTarget | null {
  let best: { target: GeneratorPathTarget; distance: number } | null = null;
  for (const pane of generatorPathPanesAt(host, x, y))
    for (const path of host.paths())
      for (const [stretch, walk] of generatorPathStretchWalks(path).entries()) {
        const distance = generatorPathScreenDistance(walk, pane, x, y);
        if (distance > GENERATOR_PATH_LINE_PX || (best && distance >= best.distance)) continue;
        best = {
          target: { path, kind: 'segment', point: stretch, handle: null, anchor: walk[0]!.clone(), pane },
          distance,
        };
      }
  return best?.target ?? null;
}

/**
 * Returns the screen distance from a client point to a world line.
 *
 * @param walk World points of the line.
 * @param pane Pane.
 * @param x Client X.
 * @param y Client Y.
 * @returns Distance in pixels; Infinity when no piece is in view.
 */
function generatorPathScreenDistance(
  walk: readonly THREE.Vector3[],
  pane: EditorViewportPickContext,
  x: number,
  y: number,
): number {
  const screen = walk.map((each) => widgetScreenProject(each, pane));
  let nearest = Infinity;
  for (let index = 1; index < screen.length; index++) {
    const [from, to] = [screen[index - 1]!, screen[index]!];
    if (!from.visible || !to.visible) continue;
    const piece = new THREE.Line3(new THREE.Vector3(from.x, from.y, 0), new THREE.Vector3(to.x, to.y, 0));
    const closest = piece.closestPointToPoint(new THREE.Vector3(x, y, 0), true, new THREE.Vector3());
    nearest = Math.min(nearest, Math.hypot(closest.x - x, closest.y - y));
  }
  return nearest;
}

/**
 * Returns the panes a client point lies in.
 *
 * @param host Edit host.
 * @param x Client X.
 * @param y Client Y.
 * @returns Panes.
 */
function generatorPathPanesAt(host: GeneratorEditHost, x: number, y: number): EditorViewportPickContext[] {
  return host.panes().filter((pane) => {
    const rect = widgetScreenRect(pane.pickElement);
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  });
}
