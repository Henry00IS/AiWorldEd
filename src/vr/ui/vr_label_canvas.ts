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
    const styleKey = `${style.background}|${style.color}|${style.size}|${style.accent ?? ''}`;
    if (text === this.text && styleKey === this.styleKey) return;
    this.text = text;
    this.styleKey = styleKey;
    const context = this.canvas.getContext('2d');
    if (!context) return;
    this.paint(context, text, style);
    this.texture.needsUpdate = true;
  }

  /**
   * Paints the label.
   *
   * @param context Canvas context.
   * @param text Text.
   * @param style Look.
   */
  private paint(context: CanvasRenderingContext2D, text: string, style: Readonly<VrLabelStyle>): void {
    const { width, height } = this.canvas;
    context.fillStyle = style.background;
    context.fillRect(0, 0, width, height);
    if (style.accent) {
      context.fillStyle = style.accent;
      context.fillRect(0, height * 0.9, width, height * 0.1);
    }
    context.fillStyle = style.color;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    let size = Math.round(height * style.size);
    context.font = `600 ${size}px system-ui, sans-serif`;
    while (size > 10 && context.measureText(text).width > width * 0.92) {
      size -= 2;
      context.font = `600 ${size}px system-ui, sans-serif`;
    }
    context.fillText(text, width / 2, height * 0.47);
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
