import * as THREE from 'three';
import { widgetScreenClip } from '@/editor/widgets/screen_button/widget_screen_clip.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';

/** A coil in the world: its points and the path points they wind round. */
export interface GeneratorPathCoilWorld {
  /** Coil points, in order. */
  points: readonly THREE.Vector3[];
  /** Path point each coil point winds round. */
  centres: readonly THREE.Vector3[];
}

/**
 * Screen path data of a coil: the half in front of its path and the half
 * behind.
 */
export interface GeneratorPathCoilStrokes {
  /** SVG path data of the parts in front. */
  front: string;
  /** SVG path data of the parts behind. */
  back: string;
}

/** Opacity of the parts of a coil behind its path. */
const GENERATOR_PATH_COIL_BACK_OPACITY = '0.32';

/** SVG namespace. */
const GENERATOR_PATH_COIL_SVG = 'http://www.w3.org/2000/svg';

/**
 * Draws coils over the panes as SVG, two strokes a coil: solid where the coil
 * passes in front of its path and faint where it passes behind, so it reads as
 * a corkscrew from any side. Each coil is two elements however many turns it
 * makes.
 */
export class GeneratorPathCoilLayer {
  /** SVG layer of each document. */
  private readonly layers = new Map<Document, SVGSVGElement>();
  /** Strokes by pane pick surface, then by key. */
  private readonly strokes = new Map<HTMLElement, Map<string, SVGPathElement>>();
  /** Strokes drawn this frame. */
  private readonly shown = new Set<SVGPathElement>();

  /**
   * Draws a coil in a pane.
   *
   * @param pane Pane.
   * @param key Key of the coil.
   * @param coil Coil in the world.
   * @param color Stroke colour.
   */
  draw(pane: EditorViewportPickContext, key: string, coil: GeneratorPathCoilWorld, color: string): void {
    const strokes = generatorPathCoilStrokes(pane, coil);
    for (const side of ['front', 'back'] as const) {
      const stroke = this.stroke(pane.pickElement, `${key}:${side}`, side === 'back');
      stroke.setAttribute('d', strokes[side]);
      stroke.setAttribute('stroke', color);
      stroke.style.display = strokes[side] ? '' : 'none';
      this.shown.add(stroke);
    }
  }

  /** Hides every stroke not drawn since the last call, then starts a new frame. */
  hideOthers(): void {
    for (const pane of this.strokes.values())
      for (const stroke of pane.values()) if (!this.shown.has(stroke)) stroke.style.display = 'none';
    this.shown.clear();
  }

  /** Removes every layer. */
  dispose(): void {
    for (const layer of this.layers.values()) layer.remove();
    this.layers.clear();
    this.strokes.clear();
    this.shown.clear();
  }

  /**
   * Returns the stroke of a key in a pane, creating it on first use.
   *
   * @param pick Pane pick surface.
   * @param key Key.
   * @param back True for the faint stroke behind the path.
   * @returns Stroke.
   */
  private stroke(pick: HTMLElement, key: string, back: boolean): SVGPathElement {
    const pane = this.strokes.get(pick) ?? new Map<string, SVGPathElement>();
    this.strokes.set(pick, pane);
    const existing = pane.get(key);
    if (existing) return existing;
    const stroke = pick.ownerDocument.createElementNS(GENERATOR_PATH_COIL_SVG, 'path');
    stroke.setAttribute('fill', 'none');
    stroke.setAttribute('stroke-linejoin', 'round');
    stroke.setAttribute('stroke-linecap', 'round');
    stroke.setAttribute('stroke-width', back ? '1.25' : '1.75');
    if (back) stroke.setAttribute('stroke-opacity', GENERATOR_PATH_COIL_BACK_OPACITY);
    stroke.dataset['pathCoil'] = back ? 'back' : 'front';
    this.layer(pick.ownerDocument).append(stroke);
    pane.set(key, stroke);
    return stroke;
  }

  /**
   * Returns the SVG layer of a document, creating it the first time.
   *
   * @param doc Document.
   * @returns Layer.
   */
  private layer(doc: Document): SVGSVGElement {
    const existing = this.layers.get(doc);
    if (existing) return existing;
    const layer = doc.createElementNS(GENERATOR_PATH_COIL_SVG, 'svg');
    Object.assign(layer.style, GENERATOR_PATH_COIL_LAYER_STYLE);
    layer.setAttribute('aria-hidden', 'true');
    doc.body.append(layer);
    this.layers.set(doc, layer);
    return layer;
  }
}

/**
 * Returns whether a coil point faces the camera of a pane: whether it lies on
 * the near side of the path point it winds round.
 *
 * @param pane Pane.
 * @param centre Path point.
 * @param offset Way from the path point to the coil.
 * @returns True in front of the path.
 */
export function generatorPathCoilFacing(
  pane: EditorViewportPickContext,
  centre: THREE.Vector3,
  offset: THREE.Vector3,
): boolean {
  const camera = pane.camera;
  const toward = (camera as THREE.OrthographicCamera).isOrthographicCamera
    ? camera.getWorldDirection(new THREE.Vector3()).negate()
    : new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld).sub(centre);
  return offset.dot(toward) >= 0;
}

/**
 * Returns the screen strokes of a coil in a pane, each step put in front or
 * behind by its middle.
 *
 * @param pane Pane.
 * @param coil Coil in the world.
 * @returns Path data in client coordinates.
 */
export function generatorPathCoilStrokes(
  pane: EditorViewportPickContext,
  coil: GeneratorPathCoilWorld,
): GeneratorPathCoilStrokes {
  const parts = { front: [] as string[], back: [] as string[] };
  const ends: { front: [number, number] | null; back: [number, number] | null } = { front: null, back: null };
  for (let index = 0; index + 1 < coil.points.length; index++) {
    const side = generatorPathCoilStepSide(pane, coil, index);
    const segment = widgetScreenClip(coil.points[index]!, coil.points[index + 1]!, pane);
    if (!segment) continue;
    const last = ends[side];
    const joined = last !== null && Math.abs(last[0] - segment.x0) < 0.5 && Math.abs(last[1] - segment.y0) < 0.5;
    const start = joined ? '' : `M${generatorPathCoilNumber(segment.x0)} ${generatorPathCoilNumber(segment.y0)}`;
    parts[side].push(`${start}L${generatorPathCoilNumber(segment.x1)} ${generatorPathCoilNumber(segment.y1)}`);
    ends[side] = [segment.x1, segment.y1];
  }
  return { front: parts.front.join(''), back: parts.back.join('') };
}

/**
 * Returns whether one step of a coil is in front of its path or behind it.
 *
 * @param pane Pane.
 * @param coil Coil in the world.
 * @param index Index of the step's first point.
 * @returns Side.
 */
function generatorPathCoilStepSide(
  pane: EditorViewportPickContext,
  coil: GeneratorPathCoilWorld,
  index: number,
): 'front' | 'back' {
  const centre = coil.centres[index]!.clone()
    .add(coil.centres[index + 1]!)
    .multiplyScalar(0.5);
  const point = coil.points[index]!.clone()
    .add(coil.points[index + 1]!)
    .multiplyScalar(0.5);
  return generatorPathCoilFacing(pane, centre, point.sub(centre)) ? 'front' : 'back';
}

/**
 * Writes a client coordinate with one decimal.
 *
 * @param value Coordinate.
 * @returns Text.
 */
function generatorPathCoilNumber(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** Inline style of a coil layer: the whole window, under the path's points. */
const GENERATOR_PATH_COIL_LAYER_STYLE: Partial<CSSStyleDeclaration> = {
  position: 'fixed',
  left: '0',
  top: '0',
  width: '100%',
  height: '100%',
  overflow: 'visible',
  pointerEvents: 'none',
  zIndex: '4',
};
