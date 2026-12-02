import * as THREE from 'three';
import type { WidgetScreenElements } from '@/editor/widgets/screen_button/widget_screen_elements.js';
import type { WidgetScreenCanvas, WidgetScreenDotLook } from '@/editor/widgets/screen_button/widget_screen_canvas.js';
import { widgetScreenRect } from '@/editor/widgets/screen_button/widget_screen_rect.js';
import { ThemeCss } from '@/ui/theme/theme_ui_css_variables.js';
import type { GeneratorPathCoilLayer, GeneratorPathCoilWorld } from './generator_path_coil_layer.js';
import {
  GENERATOR_PATH_COIL_MIN_RADIUS_PX,
  generatorPathCoilScreen,
  generatorPathCoilWiden,
} from './generator_path_coil_screen.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import type { PathAsset } from '@/path/model/path_asset.js';
import { pathEditSelected } from '@/path/edit/path_edit_selection.js';
import {
  pathAssetTwistSize,
  pathAssetTwistView,
  type PathAssetTwistCoil,
  type PathAssetTwistUp,
  type PathAssetTwistView,
} from '@/path/model/path_asset_twist_view.js';

/**
 * Colour of twist lines, coils and handles: apart from the path's own colour
 * and from the axis colours, in light and dark themes.
 */
export const GENERATOR_PATH_TWIST_COLOR = '#a77bff';

/** Fewest turns a coil makes before it is labelled with its turns. */
export const GENERATOR_PATH_TWIST_LABEL_TURNS = 1;

/** About half the height in pixels of a turn label. */
const GENERATOR_PATH_TWIST_LABEL_HALF_HEIGHT_PX = 8;

/** Gap in pixels between a coil and its label, which sits above it. */
const GENERATOR_PATH_TWIST_LABEL_GAP_PX = 10;

/** Elements a path's twist is drawn with. */
export interface GeneratorPathTwistLayers {
  /** Handle dots. */
  dots: WidgetScreenCanvas;
  /** Up lines. */
  lines: WidgetScreenCanvas;
  /** Turn labels. */
  labels: WidgetScreenElements;
  /** Coils. */
  coils: GeneratorPathCoilLayer;
}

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
export function generatorPathTwistLines(path: ModifierStackPath): readonly GeneratorPathTwistLine[] {
  const selection = pathEditSelected();
  const known = GENERATOR_PATH_TWIST_LINES.get(path.path);
  if (known?.selection === selection && known.frame.equals(path.frame)) return known.lines;
  const mine = selection?.stepId === path.stepId && selection.name === path.name ? selection.points : [];
  const ups = path.path.tilts || mine.length > 0 ? generatorPathTwistView(path).ups : [];
  const picked = new Set(mine);
  const shown = path.path.tilts ? ups : ups.filter((up) => picked.has(up.point));
  const lines = shown.map((up) => generatorPathTwistWorld(path, up));
  GENERATOR_PATH_TWIST_LINES.set(path.path, { selection, frame: path.frame.clone(), lines });
  return lines;
}

/** Up lines of each path, kept while its selection and frame stay. */
const GENERATOR_PATH_TWIST_LINES = new WeakMap<
  PathAsset,
  { selection: unknown; frame: THREE.Matrix4; lines: readonly GeneratorPathTwistLine[] }
>();

/**
 * Returns the up lines of the selected points, which twist the path when
 * dragged.
 *
 * @param path Path input.
 * @returns Up lines in the world.
 */
export function generatorPathTwistHandles(path: ModifierStackPath): readonly GeneratorPathTwistLine[] {
  const selection = pathEditSelected();
  if (selection?.stepId !== path.stepId || selection.name !== path.name) return [];
  const picked = new Set(selection.points);
  return generatorPathTwistLines(path).filter((line) => picked.has(line.point));
}

/**
 * Draws a path's twist: up lines, a diamond handle on the tip of each selected
 * point's line, and a coil round each stretch whose twist changes, labelled
 * with its turns from one turn on.
 *
 * @param layers Elements to draw with.
 * @param pane Pane.
 * @param path Path input.
 * @param shown Elements shown this frame.
 */
export function generatorPathTwistDraw(
  layers: GeneratorPathTwistLayers,
  pane: EditorViewportPickContext,
  path: ModifierStackPath,
  shown: Set<HTMLElement>,
): void {
  for (const line of generatorPathTwistLines(path))
    layers.lines.line(pane, line.from, line.to, {
      width: 2,
      color: GENERATOR_PATH_TWIST_COLOR,
      tag: { role: 'up', index: line.point, selected: false },
    });
  for (const handle of generatorPathTwistHandles(path))
    layers.dots.dot(pane, handle.to, generatorPathTwistHandleLook(handle.point));
  for (const coil of path.path.tilts ? generatorPathTwistView(path).coils : [])
    generatorPathTwistCoilDraw(layers, pane, path, coil, shown);
}

/**
 * Draws one coil and, from a whole turn on, its label.
 *
 * @param layers Elements to draw with.
 * @param pane Pane.
 * @param path Path input.
 * @param coil Coil in the path's own coordinates.
 * @param shown Elements shown this frame.
 */
function generatorPathTwistCoilDraw(
  layers: GeneratorPathTwistLayers,
  pane: EditorViewportPickContext,
  path: ModifierStackPath,
  coil: PathAssetTwistCoil,
  shown: Set<HTMLElement>,
): void {
  const world = generatorPathTwistCoilWorld(coil, path.frame);
  const screen = generatorPathCoilScreen(pane, world);
  const drawn = screen ? generatorPathCoilWiden(world, screen.radius) : world;
  layers.coils.draw(pane, `${path.key}:c${coil.stretch}`, drawn, GENERATOR_PATH_TWIST_COLOR);
  if (!screen || Math.abs(coil.turns) < GENERATOR_PATH_TWIST_LABEL_TURNS) return;
  const text = generatorPathTwistTurnsText(coil.turns);
  const radius = Math.max(screen.radius, GENERATOR_PATH_COIL_MIN_RADIUS_PX);
  const half = generatorPathTwistTextHalf(text);
  if (Math.max(screen.span, 2 * radius) < half) return;
  const out = radius + GENERATOR_PATH_TWIST_LABEL_GAP_PX;
  const [x, y] = [screen.x + screen.up[0] * out, screen.y + screen.up[1] * out];
  if (!generatorPathTwistLabelFits(pane, x, y, half)) return;
  const label = layers.labels.place(pane, `${path.key}:l${coil.stretch}`, world.centres[screen.index]!);
  Object.assign(label.style, { left: `${x}px`, top: `${y}px` });
  label.textContent = text;
  shown.add(label);
}

/**
 * Returns whether a turn label centred at a client point lies wholly inside its
 * pane, so it never spills over another pane or the panels.
 *
 * @param pane Pane.
 * @param x Client X of the label's centre.
 * @param y Client Y of the label's centre.
 * @param half Half the label's width.
 * @returns True when it fits.
 */
function generatorPathTwistLabelFits(pane: EditorViewportPickContext, x: number, y: number, half: number): boolean {
  const rect = widgetScreenRect(pane.pickElement);
  const tall = GENERATOR_PATH_TWIST_LABEL_HALF_HEIGHT_PX;
  return x - half >= rect.left && x + half <= rect.right && y - tall >= rect.top && y + tall <= rect.bottom;
}

/** World points of each coil, kept while its object stays where it is. */
const GENERATOR_PATH_TWIST_WORLDS = new WeakMap<
  PathAssetTwistCoil,
  { frame: THREE.Matrix4; world: GeneratorPathCoilWorld }
>();

/**
 * Returns a coil in the world, worked out again only once its object moves.
 *
 * @param coil Coil in the path's own coordinates.
 * @param frame Matrix from the path's coordinates to the world.
 * @returns Coil in the world.
 */
function generatorPathTwistCoilWorld(coil: PathAssetTwistCoil, frame: THREE.Matrix4): GeneratorPathCoilWorld {
  const known = GENERATOR_PATH_TWIST_WORLDS.get(coil);
  if (known?.frame.equals(frame)) return known.world;
  const world = {
    points: coil.points.map((point) => point.clone().applyMatrix4(frame)),
    centres: coil.centres.map((centre) => centre.clone().applyMatrix4(frame)),
  };
  GENERATOR_PATH_TWIST_WORLDS.set(coil, { frame: frame.clone(), world });
  return world;
}

/**
 * Returns how many turns a coil makes, to one decimal, such as 1 turn or 2.5
 * turns.
 *
 * @param turns Turns, either way.
 * @returns Text.
 */
export function generatorPathTwistTurnsText(turns: number): string {
  const count = Math.round(Math.abs(turns) * 10) / 10;
  return `${count} ${count === 1 ? 'turn' : 'turns'}`;
}

/**
 * Hides each shown turn label that would cover another, as where coils seen end
 * on lie one inside another; labels of more turns are kept first.
 *
 * @param shown Elements shown this frame; covered labels are taken out.
 */
export function generatorPathTwistLabelsSpread(shown: Set<HTMLElement>): void {
  const kept: { x: number; y: number; half: number }[] = [];
  const labels = [...shown].filter((label) => label.dataset['pathTwistTurns'] === 'true' && !label.hidden);
  labels.sort((a, b) => parseFloat(b.textContent ?? '') - parseFloat(a.textContent ?? ''));
  for (const label of labels) {
    const box = {
      x: parseFloat(label.style.left),
      y: parseFloat(label.style.top),
      half: generatorPathTwistLabelHalf(label),
    };
    const covers = kept.some(
      (other) => Math.abs(other.x - box.x) < other.half + box.half && Math.abs(other.y - box.y) < 16,
    );
    if (covers) shown.delete(label);
    else kept.push(box);
  }
}

/**
 * Returns about half the width of a turn label in pixels, from its text.
 *
 * @param label Label element.
 * @returns Half width.
 */
function generatorPathTwistLabelHalf(label: HTMLElement): number {
  return generatorPathTwistTextHalf(label.textContent ?? '');
}

/**
 * Returns about half the width in pixels of a turn label showing a text.
 *
 * @param text Label text.
 * @returns Half width.
 */
function generatorPathTwistTextHalf(text: string): number {
  return (text.length * 7 + 12) / 2;
}

/**
 * Creates a turn label in a document.
 *
 * @param doc Document.
 * @returns Label element, in the body.
 */
export function generatorPathTwistLabelCreate(doc: Document): HTMLElement {
  const label = doc.createElement('div');
  label.dataset['pathTwistTurns'] = 'true';
  Object.assign(label.style, GENERATOR_PATH_TWIST_LABEL_STYLE);
  doc.body.append(label);
  return label;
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

/** Edge of a twist handle, so it stands out on light and dark surfaces alike. */
const GENERATOR_PATH_TWIST_HANDLE_EDGE = 'rgba(24, 14, 48, 0.9)';

/**
 * Returns the look of a twist handle: a diamond, apart from the round points.
 *
 * @param point Point index.
 * @returns Look.
 */
function generatorPathTwistHandleLook(point: number): WidgetScreenDotLook {
  return {
    size: 11,
    radius: 2,
    diamond: true,
    edge: GENERATOR_PATH_TWIST_HANDLE_EDGE,
    fill: GENERATOR_PATH_TWIST_COLOR,
    tag: { role: 'twist', index: point, selected: true },
  };
}

/** Inline style of a turn label, like the ruler labels. */
const GENERATOR_PATH_TWIST_LABEL_STYLE: Partial<CSSStyleDeclaration> = {
  position: 'fixed',
  transform: 'translate(-50%, -50%)',
  padding: '1px 5px',
  borderRadius: '3px',
  font: '600 11px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  whiteSpace: 'nowrap',
  color: GENERATOR_PATH_TWIST_COLOR,
  background: ThemeCss.rulerLabelBackground,
  border: `1px solid ${ThemeCss.rulerLabelBorder}`,
  pointerEvents: 'none',
  zIndex: '5',
};
