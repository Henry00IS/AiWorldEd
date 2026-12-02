import * as THREE from 'three';
import type { WidgetScreenElements } from '@/editor/widgets/screen_button/widget_screen_elements.js';
import { ThemeCss } from '@/ui/theme/theme_ui_css_variables.js';
import type { GeneratorPathCoilLayer, GeneratorPathCoilWorld } from './generator_path_coil_layer.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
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

/** How far past its coil a label sits, as a part of the coil's radius. */
const GENERATOR_PATH_TWIST_LABEL_OUT = 1.9;

/** Elements a path's twist is drawn with. */
export interface GeneratorPathTwistLayers {
  /** Handle dots. */
  dots: WidgetScreenElements;
  /** Up lines. */
  lines: WidgetScreenElements;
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
    shown.add(generatorPathTwistPaint(layers.lines.line(pane, `${path.key}:t${line.point}`, line.from, line.to)));
  for (const handle of generatorPathTwistHandles(path)) {
    const dot = layers.dots.place(pane, `${path.key}:tw${handle.point}`, handle.to);
    dot.dataset['pathTwist'] = String(handle.point);
    Object.assign(dot.style, GENERATOR_PATH_TWIST_HANDLE_STYLE);
    shown.add(dot);
  }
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
  const { points, centres } = generatorPathTwistCoilWorld(coil, path.frame);
  layers.coils.draw(pane, `${path.key}:c${coil.stretch}`, { points, centres }, GENERATOR_PATH_TWIST_COLOR);
  if (Math.abs(coil.turns) < GENERATOR_PATH_TWIST_LABEL_TURNS) return;
  const middle = Math.floor(points.length / 2);
  const at = points[middle]!.clone().sub(centres[middle]!).multiplyScalar(GENERATOR_PATH_TWIST_LABEL_OUT);
  const label = layers.labels.place(pane, `${path.key}:l${coil.stretch}`, at.add(centres[middle]!));
  label.textContent = generatorPathTwistTurnsText(coil.turns);
  shown.add(label);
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
 * Hides each shown turn label that would cover one shown before it, as where
 * coils seen end on lie one inside another.
 *
 * @param shown Elements shown this frame; covered labels are taken out.
 */
export function generatorPathTwistLabelsSpread(shown: Set<HTMLElement>): void {
  const kept: { x: number; y: number; half: number }[] = [];
  for (const label of shown) {
    if (label.dataset['pathTwistTurns'] !== 'true' || label.hidden) continue;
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
  return ((label.textContent ?? '').length * 7 + 12) / 2;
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

/** Inline style of a twist handle: a diamond, apart from the round points. */
const GENERATOR_PATH_TWIST_HANDLE_STYLE: Partial<CSSStyleDeclaration> = {
  width: '11px',
  height: '11px',
  borderRadius: '2px',
  borderColor: GENERATOR_PATH_TWIST_COLOR,
  background: GENERATOR_PATH_TWIST_COLOR,
  transform: 'translate(-50%, -50%) rotate(45deg)',
};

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
