import type { AreaRect } from '@/layout/area/area_rect.js';

/** Integer CSS-pixel rectangle for sharp pane chrome and scissor alignment. */
export interface AreaPixelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Pixels taken from each side of an area's box for the separators around it. */
export interface AreaPixelInsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Insets of an area that keeps no separator pixels. */
export const AREA_PIXEL_INSETS_NONE: Readonly<AreaPixelInsets> = Object.freeze({
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
});

/**
 * Tolerance added before rounding so a boundary that lands on a half pixel
 * rounds the same way however its fraction was reached.
 */
const AREA_PIXEL_ROUND_EPSILON = 1e-6;

/**
 * Returns the insets every side gets when an area keeps half a separator gap on
 * each side.
 *
 * @param gapPx Full separator gap between panes in CSS pixels.
 * @returns Insets for all four sides.
 */
export function areaPixelInsetsUniform(gapPx: number): AreaPixelInsets {
  const fullGap = Math.max(0, Math.floor(gapPx));
  const halfGap = Math.floor(fullGap / 2);
  return { left: halfGap, top: halfGap, right: fullGap - halfGap, bottom: fullGap - halfGap };
}

/**
 * Converts a normalized [0,1] area rect into integer CSS pixels inside a layer.
 * Shared edges use the same rounded boundary so adjacent panes neither gap nor
 * overlap by a subpixel.
 *
 * @param rect Normalized placement rect.
 * @param layerWidth Layer width in CSS pixels.
 * @param layerHeight Layer height in CSS pixels.
 * @param gapPx Full separator gap between panes in CSS pixels.
 * @param insets Pixels kept free on each side; half a gap on every side when
 *   omitted.
 * @returns Integer pixel box inside its boundaries.
 */
export function normalizedRectToPixelRect(
  rect: AreaRect,
  layerWidth: number,
  layerHeight: number,
  gapPx: number,
  insets: AreaPixelInsets = areaPixelInsetsUniform(gapPx),
): AreaPixelRect {
  const surfaceWidth = Math.max(1, Math.floor(layerWidth));
  const surfaceHeight = Math.max(1, Math.floor(layerHeight));
  const x0 = areaPixelBoundary(rect.x, surfaceWidth, 0);
  const y0 = areaPixelBoundary(rect.y, surfaceHeight, 0);
  const x1 = areaPixelBoundary(rect.x + rect.width, surfaceWidth, x0);
  const y1 = areaPixelBoundary(rect.y + rect.height, surfaceHeight, y0);
  const width = Math.max(0, x1 - x0 - insets.left - insets.right);
  const height = Math.max(0, y1 - y0 - insets.top - insets.bottom);
  return { left: x0 + insets.left, top: y0 + insets.top, width, height };
}

/**
 * Rounds a normalized boundary to a whole pixel of the layer.
 *
 * @param value Normalized position.
 * @param size Layer size along the axis in whole pixels.
 * @param min Smallest allowed result.
 * @returns Whole-pixel boundary between `min` and `size`.
 */
function areaPixelBoundary(value: number, size: number, min: number): number {
  return clampInt(Math.round(value * size + AREA_PIXEL_ROUND_EPSILON), min, size);
}

/**
 * Clamps an integer into an inclusive range.
 *
 * @param value Value to clamp.
 * @param min Minimum.
 * @param max Maximum.
 * @returns Clamped integer.
 */
function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
