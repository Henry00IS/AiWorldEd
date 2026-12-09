import type { Vector3 } from 'three';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import { widgetScreenClip, type WidgetScreenSegment } from './widget_screen_clip.js';
import { widgetScreenProject } from './widget_screen_elements.js';
import { widgetScreenRect } from './widget_screen_rect.js';

/** What a drawn shape stands for, so it can be found again. */
export interface WidgetScreenShapeTag {
  /** Role, such as point, handle or line. */
  readonly role: string;
  /** Index of what it stands for, such as a point or stretch. */
  readonly index: number;
  /** Whether it is drawn selected. */
  readonly selected: boolean;
}

/** A line drawn over a pane, in client coordinates. */
export interface WidgetScreenLineShape extends WidgetScreenSegment {
  /** Kind of shape. */
  readonly kind: 'line';
  /** Width in pixels. */
  readonly width: number;
  /** CSS colour. */
  readonly color: string;
  /** What it stands for. */
  readonly tag: WidgetScreenShapeTag;
}

/** A dot drawn over a pane, centred on a client point. */
export interface WidgetScreenDotShape {
  /** Kind of shape. */
  readonly kind: 'dot';
  /** Client X of the centre. */
  readonly x: number;
  /** Client Y of the centre. */
  readonly y: number;
  /** Width and height in pixels. */
  readonly size: number;
  /** Corner radius in pixels; half the size makes it round. */
  readonly radius: number;
  /** Turned a quarter of a right angle, as a diamond. */
  readonly diamond: boolean;
  /** CSS colour of the edge. */
  readonly edge: string;
  /** CSS colour inside, or empty for none. */
  readonly fill: string;
  /** What it stands for. */
  readonly tag: WidgetScreenShapeTag;
}

/** A shape drawn over a pane. */
export type WidgetScreenShape = WidgetScreenLineShape | WidgetScreenDotShape;

/** Look of a dot, without where it is. */
export type WidgetScreenDotLook = Omit<WidgetScreenDotShape, 'kind' | 'x' | 'y'>;

/** Look of a line, without where it is. */
export type WidgetScreenLineLook = Omit<WidgetScreenLineShape, 'kind' | keyof WidgetScreenSegment>;

/** Width of the edge of a dot in pixels. */
const WIDGET_SCREEN_DOT_EDGE_PX = 2;

/** Shapes last painted on each canvas. */
const WIDGET_SCREEN_CANVAS_SHAPES = new WeakMap<HTMLCanvasElement, readonly WidgetScreenShape[]>();

/**
 * Returns the shapes a canvas shows.
 *
 * @param canvas Canvas.
 * @returns Shapes, in drawing order; none for a hidden canvas.
 */
export function widgetScreenCanvasShapes(canvas: HTMLCanvasElement): readonly WidgetScreenShape[] {
  return canvas.hidden ? [] : (WIDGET_SCREEN_CANVAS_SHAPES.get(canvas) ?? []);
}

/** One pane's canvas and the shapes of the frame being drawn. */
interface WidgetScreenCanvasPane {
  /** Canvas over the pane. */
  readonly canvas: HTMLCanvasElement;
  /** Shapes of this frame. */
  shapes: WidgetScreenShape[];
  /** Where the canvas was last laid, as text. */
  laid: string;
}

/**
 * Many dots and lines drawn over each pane on one canvas, instead of an element
 * each. A frame is begun, filled with shapes and ended; a canvas is painted
 * again only when its shapes or its pane changed.
 */
export class WidgetScreenCanvas {
  /** Canvas of each pane by pick surface. */
  private readonly panes = new Map<HTMLElement, WidgetScreenCanvasPane>();
  /** Pane rectangles by pick surface, read in this frame. */
  private readonly rects = new Map<HTMLElement, DOMRect>();

  /**
   * Creates the layer.
   *
   * @param zIndex Stacking order of its canvases.
   * @param name Name its canvases carry, to be found by.
   */
  constructor(
    private readonly zIndex: string,
    private readonly name: string,
  ) {}

  /** Starts a frame with no shapes. */
  begin(): void {
    for (const pane of this.panes.values()) pane.shapes = [];
    this.rects.clear();
  }

  /**
   * Adds a dot at a scene point, left out when the point is out of view.
   *
   * @param pane Pane.
   * @param position World point.
   * @param look Look of the dot.
   * @returns Whether it is in view.
   */
  dot(pane: EditorViewportPickContext, position: Vector3, look: WidgetScreenDotLook): boolean {
    const point = widgetScreenProject(position, pane);
    if (point.visible) this.add(pane, { kind: 'dot', x: point.x, y: point.y, ...look });
    return point.visible;
  }

  /**
   * Adds the part of a scene line that is in view.
   *
   * @param pane Pane.
   * @param from World start.
   * @param to World end.
   * @param look Look of the line.
   */
  line(pane: EditorViewportPickContext, from: Vector3, to: Vector3, look: WidgetScreenLineLook): void {
    this.segment(pane, widgetScreenClip(from, to, pane), look);
  }

  /**
   * Adds a line already on screen.
   *
   * @param pane Pane.
   * @param segment Client segment, or null for none.
   * @param look Look of the line.
   */
  segment(pane: EditorViewportPickContext, segment: WidgetScreenSegment | null, look: WidgetScreenLineLook): void {
    if (segment) this.add(pane, { kind: 'line', ...segment, ...look });
  }

  /** Ends a frame: paints each canvas whose shapes changed, hides empty ones. */
  end(): void {
    for (const [pick, pane] of this.panes) {
      const rect = this.rects.get(pick);
      pane.canvas.hidden = !rect || pane.shapes.length === 0;
      if (pane.canvas.hidden || !rect) continue;
      const moved = widgetScreenCanvasLay(pane, rect);
      if (!moved && widgetScreenShapesSame(WIDGET_SCREEN_CANVAS_SHAPES.get(pane.canvas), pane.shapes)) continue;
      WIDGET_SCREEN_CANVAS_SHAPES.set(pane.canvas, pane.shapes);
      widgetScreenCanvasPaint(pane.canvas, rect, pane.shapes);
    }
  }

  /**
   * Returns every canvas.
   *
   * @returns Canvases.
   */
  canvases(): HTMLCanvasElement[] {
    return [...this.panes.values()].map((pane) => pane.canvas);
  }

  /** Removes every canvas from its document. */
  dispose(): void {
    for (const pane of this.panes.values()) pane.canvas.remove();
    this.panes.clear();
  }

  /**
   * Adds a shape to a pane's frame, making its canvas on first use.
   *
   * @param pane Pane.
   * @param shape Shape.
   */
  private add(pane: EditorViewportPickContext, shape: WidgetScreenShape): void {
    const pick = pane.pickElement;
    if (!this.rects.has(pick)) this.rects.set(pick, widgetScreenRect(pick));
    const known = this.panes.get(pick) ?? { canvas: this.create(pick.ownerDocument), shapes: [], laid: '' };
    this.panes.set(pick, known);
    known.shapes.push(shape);
  }

  /**
   * Makes a canvas that never takes the pointer, in a pane's document.
   *
   * @param doc Document.
   * @returns Canvas, in the body.
   */
  private create(doc: Document): HTMLCanvasElement {
    const canvas = doc.createElement('canvas');
    canvas.dataset['screenCanvas'] = this.name;
    Object.assign(canvas.style, { position: 'fixed', pointerEvents: 'none', zIndex: this.zIndex });
    doc.body.append(canvas);
    return canvas;
  }
}

/**
 * Lays a canvas over its pane, sized for sharp pixels.
 *
 * @param pane Pane canvas.
 * @param rect Pane rectangle.
 * @returns True when it moved or changed size.
 */
function widgetScreenCanvasLay(pane: WidgetScreenCanvasPane, rect: DOMRect): boolean {
  const scale = pane.canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
  const laid = `${rect.left},${rect.top},${rect.width},${rect.height},${scale}`;
  if (laid === pane.laid) return false;
  pane.laid = laid;
  Object.assign(pane.canvas.style, {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
  pane.canvas.width = Math.max(1, Math.round(rect.width * scale));
  pane.canvas.height = Math.max(1, Math.round(rect.height * scale));
  return true;
}

/**
 * Returns whether two shape lists draw the same.
 *
 * @param before Shapes painted before, if any.
 * @param after Shapes now.
 * @returns True when they match.
 */
function widgetScreenShapesSame(before: readonly WidgetScreenShape[] | undefined, after: readonly WidgetScreenShape[]) {
  if (!before || before.length !== after.length) return false;
  return after.every((shape, index) => widgetScreenShapeSame(before[index]!, shape));
}

/**
 * Returns whether two shapes draw the same.
 *
 * @param a Shape.
 * @param b Shape.
 * @returns True when they match.
 */
function widgetScreenShapeSame(a: WidgetScreenShape, b: WidgetScreenShape): boolean {
  if (a.kind === 'line' && b.kind === 'line')
    return (
      a.x0 === b.x0 && a.y0 === b.y0 && a.x1 === b.x1 && a.y1 === b.y1 && a.width === b.width && a.color === b.color
    );
  if (a.kind !== 'dot' || b.kind !== 'dot') return false;
  return (
    a.x === b.x && a.y === b.y && a.fill === b.fill && a.edge === b.edge && a.size === b.size && a.diamond === b.diamond
  );
}

/**
 * Paints shapes on a canvas laid over a pane.
 *
 * @param canvas Canvas.
 * @param rect Pane rectangle.
 * @param shapes Shapes in client coordinates.
 */
function widgetScreenCanvasPaint(canvas: HTMLCanvasElement, rect: DOMRect, shapes: readonly WidgetScreenShape[]): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const scale = canvas.width / Math.max(1, rect.width);
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.setTransform(scale, 0, 0, scale, -rect.left * scale, -rect.top * scale);
  const colors = new Map<string, string>();
  const color = (css: string): string => widgetScreenCanvasColor(canvas, css, colors);
  for (const shape of shapes)
    if (shape.kind === 'line') widgetScreenCanvasLine(context, shape, color);
    else widgetScreenCanvasDot(context, shape, color);
}

/**
 * Paints a line as an element border would: its width lying on one side of the
 * line, below it when it runs to the right.
 *
 * @param context Canvas context.
 * @param shape Line.
 * @param color Resolves a CSS colour.
 */
function widgetScreenCanvasLine(
  context: CanvasRenderingContext2D,
  shape: WidgetScreenLineShape,
  color: (css: string) => string,
): void {
  const length = Math.hypot(shape.x1 - shape.x0, shape.y1 - shape.y0) || 1;
  const [nx, ny] = [
    (-(shape.y1 - shape.y0) / length) * (shape.width / 2),
    ((shape.x1 - shape.x0) / length) * (shape.width / 2),
  ];
  context.beginPath();
  context.moveTo(shape.x0 + nx, shape.y0 + ny);
  context.lineTo(shape.x1 + nx, shape.y1 + ny);
  context.lineWidth = shape.width;
  context.strokeStyle = color(shape.color);
  context.stroke();
}

/**
 * Paints a dot as an element with a border would: the fill under the whole dot
 * and the edge inside its outline.
 *
 * @param context Canvas context.
 * @param shape Dot.
 * @param color Resolves a CSS colour.
 */
function widgetScreenCanvasDot(
  context: CanvasRenderingContext2D,
  shape: WidgetScreenDotShape,
  color: (css: string) => string,
): void {
  context.save();
  context.translate(shape.x, shape.y);
  if (shape.diamond) context.rotate(Math.PI / 4);
  if (shape.fill) {
    widgetScreenCanvasRound(context, shape.size, shape.radius, 0);
    context.fillStyle = color(shape.fill);
    context.fill();
  }
  widgetScreenCanvasRound(context, shape.size, shape.radius, WIDGET_SCREEN_DOT_EDGE_PX / 2);
  context.lineWidth = WIDGET_SCREEN_DOT_EDGE_PX;
  context.strokeStyle = color(shape.edge);
  context.stroke();
  context.restore();
}

/**
 * Starts the outline of a square with rounded corners round the origin.
 *
 * @param context Canvas context.
 * @param size Width and height in pixels.
 * @param radius Corner radius in pixels.
 * @param inset Pixels to keep inside the square.
 */
function widgetScreenCanvasRound(context: CanvasRenderingContext2D, size: number, radius: number, inset: number): void {
  const half = size / 2 - inset;
  context.beginPath();
  context.roundRect(-half, -half, 2 * half, 2 * half, Math.max(0, radius - inset));
}

/**
 * Resolves a CSS colour, such as a theme variable, for a canvas.
 *
 * @param canvas Canvas, whose document holds the theme.
 * @param css CSS colour.
 * @param known Colours resolved in this paint.
 * @returns Colour a canvas takes.
 */
function widgetScreenCanvasColor(canvas: HTMLCanvasElement, css: string, known: Map<string, string>): string {
  const found = known.get(css);
  if (found) return found;
  const [, name, fallback] = /^var\((--[^,)]+)(?:,\s*(.*))?\)$/.exec(css) ?? [];
  const view = canvas.ownerDocument.defaultView;
  const value = name && view ? view.getComputedStyle(canvas).getPropertyValue(name).trim() : '';
  const resolved = value || fallback?.trim() || css;
  known.set(css, resolved);
  return resolved;
}
