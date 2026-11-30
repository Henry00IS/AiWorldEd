import { describe, expect, it } from 'vitest';
import { normalizedRectToPixelRect } from '@/layout/area/area_pixel_rect.js';

describe('normalizedRectToPixelRect', () => {
  it('should produce integer pixel boxes that share rounded edges', () => {
    const layerWidth = 1001;
    const layerHeight = 800;
    const left = normalizedRectToPixelRect({ x: 0, y: 0, width: 0.5, height: 1 }, layerWidth, layerHeight, 0);
    const right = normalizedRectToPixelRect({ x: 0.5, y: 0, width: 0.5, height: 1 }, layerWidth, layerHeight, 0);
    expect(Number.isInteger(left.left)).toBe(true);
    expect(Number.isInteger(left.width)).toBe(true);
    expect(Number.isInteger(right.left)).toBe(true);
    expect(left.left + left.width).toBe(right.left);
    expect(left.width + right.width).toBe(layerWidth);
  });

  it('should inset by integer half-gaps without fractional CSS', () => {
    const rect = normalizedRectToPixelRect({ x: 0, y: 0, width: 1, height: 1 }, 200, 100, 4);
    expect(rect.left).toBe(2);
    expect(rect.top).toBe(2);
    expect(rect.width).toBe(196);
    expect(rect.height).toBe(96);
  });
});

describe('normalizedRectToPixelRect rounding', () => {
  it('rounds a boundary on a half pixel up even when its fraction comes out just below', () => {
    const half = (0.5 * 1179) / 1599;
    expect(half * 1599).toBeLessThanOrEqual(589.5);
    const left = normalizedRectToPixelRect({ x: 0, y: 0, width: half, height: 1 }, 1599, 800, 0);
    expect(left.width).toBe(Math.round(589.5));
  });

  it('uses the given insets instead of half gaps', () => {
    const rect = normalizedRectToPixelRect({ x: 0.5, y: 0, width: 0.5, height: 1 }, 1000, 500, 4, {
      left: 2,
      top: 0,
      right: 0,
      bottom: 0,
    });
    expect(rect).toEqual({ left: 502, top: 0, width: 498, height: 500 });
  });

  it('never returns a negative size when the insets are larger than the box', () => {
    const rect = normalizedRectToPixelRect({ x: 0, y: 0, width: 0.001, height: 0.001 }, 1000, 500, 4);
    expect(rect.width).toBe(0);
    expect(rect.height).toBe(0);
  });

  it.each([999, 1000, 1001, 1279, 1366, 1599])('shares every boundary between neighbours at width %i', (width) => {
    const cuts = [0, 0.137, 0.5, 0.7375, 0.875, 1];
    const boxes = cuts
      .slice(1)
      .map((cut, i) =>
        normalizedRectToPixelRect({ x: cuts[i]!, y: 0, width: cut - cuts[i]!, height: 1 }, width, 10, 0),
      );
    boxes.slice(1).forEach((box, i) => expect(box.left).toBe(boxes[i]!.left + boxes[i]!.width));
    expect(boxes.reduce((sum, box) => sum + box.width, 0)).toBe(width);
    boxes.forEach((box) => Object.values(box).forEach((value) => expect(Number.isInteger(value)).toBe(true)));
  });
});
