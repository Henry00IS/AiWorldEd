import * as THREE from 'three';
import { VR_THEME } from '@/vr/vr_theme.js';

/** How a label is drawn. */
export interface VrLabelStyle {
  background: string;
  color: string;
  /** Font size as a share of the canvas height. */
  size: number;
  /** Accent bar color along the bottom, or null. */
  accent: string | null;
  /**
   * Edge line color of a rounded key face; without it the face fills the
   * canvas.
   */
  edge?: string;
}

/**
 * Sets the label font.
 *
 * @param context Canvas context.
 * @param size Pixel size.
 */
function vrLabelFont(context: CanvasRenderingContext2D, size: number): void {
  context.font = `600 ${size}px system-ui, sans-serif`;
}

/** Smallest label font size in pixels. */
const VR_LABEL_SIZE_MIN = 10;

/**
 * Finds the largest size (down from a start) at which every line fits: one
 * measure at the start size scales straight to the fitting size (text width
 * grows with the font size), then a pixel at a time absorbs rounding, so a page
 * of long tool names draws in a frame instead of dozens of measures each.
 *
 * @param context Canvas context.
 * @param lines Lines.
 * @param size Starting pixel size.
 * @param maxWidth Width the lines must fit.
 * @returns Pixel size.
 */
export function vrLabelFit(
  context: CanvasRenderingContext2D,
  lines: readonly string[],
  size: number,
  maxWidth: number,
): number {
  vrLabelFont(context, size);
  const widest = (): number => Math.max(0, ...lines.map((line) => context.measureText(line).width));
  const first = widest();
  let fitted = first > maxWidth ? Math.max(VR_LABEL_SIZE_MIN, Math.floor((size * maxWidth) / first)) : size;
  vrLabelFont(context, fitted);
  while (fitted > VR_LABEL_SIZE_MIN && widest() > maxWidth) {
    fitted -= 1;
    vrLabelFont(context, fitted);
  }
  return fitted;
}

/** Separator between the parts of a status line, where it breaks first. */
const VR_LABEL_SEPARATOR = /\s+·\s+/g;

/**
 * Splits text into two lines: at the part separator (·) nearest its middle,
 * dropping that separator, else at the space nearest its middle.
 *
 * @param text Text.
 * @returns The two lines, or null without a space.
 */
export function vrLabelSplit(text: string): [string, string] | null {
  const separators = [...text.matchAll(VR_LABEL_SEPARATOR)];
  const middle = (match: RegExpMatchArray): number => Math.abs((match.index ?? 0) - text.length / 2);
  const best = separators.reduce<RegExpMatchArray | null>((a, b) => (a && middle(a) <= middle(b) ? a : b), null);
  if (best) return [text.slice(0, best.index), text.slice((best.index ?? 0) + best[0].length)];
  return vrLabelSplitAtSpace(text);
}

/**
 * Splits text into two lines at the space nearest its middle.
 *
 * @param text Text.
 * @returns The two lines, or null without a space.
 */
function vrLabelSplitAtSpace(text: string): [string, string] | null {
  let best = -1;
  for (let index = text.indexOf(' '); index >= 0; index = text.indexOf(' ', index + 1))
    if (best < 0 || Math.abs(index - text.length / 2) < Math.abs(best - text.length / 2)) best = index;
  return best < 0 ? null : [text.slice(0, best), text.slice(best + 1)];
}

/**
 * Arrow glyphs drawn as shapes instead of text (crisp at any size, and no
 * fallback font needed), as turns of a right-pointing arrow.
 */
const VR_LABEL_ARROW_TURNS: Readonly<Record<string, number>> = { '▶': 0, '▼': 0.25, '◀': 0.5, '▲': 0.75 };

/**
 * Returns the corners of an arrow triangle centered in a box.
 *
 * @param width Box width.
 * @param height Box height.
 * @param turns Direction in turns, clockwise from pointing right (canvas y
 *   points down).
 * @returns Three [x, y] corners.
 */
export function vrLabelArrowCorners(width: number, height: number, turns: number): [number, number][] {
  const radius = Math.min(width, height) * 0.24;
  const angle = turns * Math.PI * 2;
  return [0, 1, 2].map((corner) => {
    const at = angle + (corner * Math.PI * 2) / 3;
    return [width / 2 + Math.cos(at) * radius, height * 0.48 + Math.sin(at) * radius];
  });
}

/** Separator after each repeat of a scrolling strip. */
export const VR_LABEL_MARQUEE_GAP = '   •   ';

/** Default tile label look. */
export const VR_LABEL_TILE: Readonly<VrLabelStyle> = {
  background: VR_THEME.displayBackground,
  color: '#e8edf5',
  size: 0.3,
  accent: null,
};

/**
 * A text label on a reused canvas texture: drawing new text redraws the same
 * canvas (no new textures), so pages of tool names cost nothing per frame.
 */
export class VrLabelCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  private text = '';
  private styleKey = '';

  /**
   * Creates a label.
   *
   * @param width Canvas width in pixels.
   * @param height Canvas height in pixels.
   */
  constructor(width: number, height: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  /**
   * Draws text (skipped when unchanged).
   *
   * @param text Text.
   * @param style Look.
   */
  draw(text: string, style: Readonly<VrLabelStyle> = VR_LABEL_TILE): void {
    const styleKey = `${style.background}|${style.color}|${style.size}|${style.accent ?? ''}|${style.edge ?? ''}`;
    if (text === this.text && styleKey === this.styleKey) return;
    this.text = text;
    this.styleKey = styleKey;
    const context = this.canvas.getContext('2d');
    if (!context) return;
    this.paint(context, text, style);
    this.texture.needsUpdate = true;
  }

  /**
   * Paints the label: a rounded face (with an edge line when the style has
   * one), and the text on one line, or on two when one line would have to
   * shrink a lot.
   *
   * @param context Canvas context.
   * @param text Text.
   * @param style Look.
   */
  private paint(context: CanvasRenderingContext2D, text: string, style: Readonly<VrLabelStyle>): void {
    const { width, height } = this.canvas;
    context.clearRect(0, 0, width, height);
    this.paintFace(context, style);
    context.fillStyle = style.color;
    const turns = VR_LABEL_ARROW_TURNS[text];
    if (turns !== undefined) return this.paintArrow(context, turns);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const target = Math.round(height * style.size);
    const single = vrLabelFit(context, [text], target, width * 0.9);
    const lines = vrLabelSplit(text);
    const double = lines ? vrLabelFit(context, lines, Math.min(target, Math.round(height * 0.34)), width * 0.9) : 0;
    if (!lines || single >= target * 0.8 || double <= single) {
      vrLabelFont(context, single);
      return context.fillText(text, width / 2, height * 0.48);
    }
    vrLabelFont(context, double);
    lines.forEach((line, index) => context.fillText(line, width / 2, height * (index === 0 ? 0.31 : 0.67)));
  }

  /**
   * Paints an arrow triangle in the current fill color.
   *
   * @param context Canvas context.
   * @param turns Direction in turns, clockwise from pointing right.
   */
  private paintArrow(context: CanvasRenderingContext2D, turns: number): void {
    const corners = vrLabelArrowCorners(this.canvas.width, this.canvas.height, turns);
    context.beginPath();
    corners.forEach(([x, y], index) => (index === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
    context.closePath();
    context.fill();
  }

  /**
   * Paints the label's face: rounded, with an optional edge line and accent
   * bar.
   *
   * @param context Canvas context.
   * @param style Look.
   */
  private paintFace(context: CanvasRenderingContext2D, style: Readonly<VrLabelStyle>): void {
    const { width, height } = this.canvas;
    const inset = style.edge ? Math.max(2, Math.round(height * 0.03)) : 0;
    context.beginPath();
    context.roundRect(inset, inset, width - inset * 2, height - inset * 2, style.edge ? height * 0.16 : 0);
    context.fillStyle = style.background;
    context.fill();
    if (style.edge) {
      context.lineWidth = inset;
      context.strokeStyle = style.edge;
      context.stroke();
    }
    if (!style.accent) return;
    context.fillStyle = style.accent;
    context.fillRect(width * 0.12, height * 0.84, width * 0.76, height * 0.07);
  }

  /**
   * Draws text as a seamless strip for scrolling: the text and a separator
   * repeat a whole number of times across the canvas width (squeezed a little
   * to fit), so a texture that wraps horizontally scrolls without a jump.
   *
   * @param text Text of one repeat.
   * @param style Colors and size.
   */
  drawMarquee(text: string, style: Readonly<VrLabelStyle>): void {
    const unit = `${text}${VR_LABEL_MARQUEE_GAP}`;
    const styleKey = `marquee|${style.background}|${style.color}|${style.size}|${style.accent ?? ''}`;
    if (unit === this.text && styleKey === this.styleKey) return;
    this.text = unit;
    this.styleKey = styleKey;
    const context = this.canvas.getContext('2d');
    if (!context) return;
    this.paintMarquee(context, unit, style);
    this.texture.needsUpdate = true;
  }

  /**
   * Paints the repeated strip.
   *
   * @param context Canvas context.
   * @param unit Text and separator of one repeat.
   * @param style Colors and size.
   */
  private paintMarquee(context: CanvasRenderingContext2D, unit: string, style: Readonly<VrLabelStyle>): void {
    const { width, height } = this.canvas;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = style.background;
    context.fillRect(0, 0, width, height);
    context.fillStyle = style.color;
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.font = `700 ${Math.round(height * style.size)}px system-ui, sans-serif`;
    const unitWidth = Math.max(1, context.measureText(unit).width);
    const repeats = Math.max(1, Math.round(width / unitWidth));
    context.setTransform(width / (repeats * unitWidth), 0, 0, 1, 0, 0);
    for (let index = 0; index < repeats; index++) context.fillText(unit, index * unitWidth, height * 0.5);
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** Frees the texture. */
  dispose(): void {
    this.texture.dispose();
  }
}
