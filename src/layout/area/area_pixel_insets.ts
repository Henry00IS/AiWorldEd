import type { AreaLeafPayload } from '@/layout/area/area_editor_type.js';
import type { AreaLeafPlacement } from '@/layout/area/area_leaf_placement.js';
import { areaPixelInsetsUniform, type AreaPixelInsets } from '@/layout/area/area_pixel_rect.js';
import { areaNumbersNearlyEqual, areaRectBottom, areaRectRight, type AreaRect } from '@/layout/area/area_rect.js';

/**
 * Tells whether an area hosts a panel such as the Outliner rather than a 3D
 * view.
 *
 * @param payload Area payload.
 * @returns True for panel areas.
 */
export function areaPayloadIsPanel(payload: AreaLeafPayload): boolean {
  return payload.editorType !== 'viewport';
}

/**
 * Returns the separator insets of one area. 3D views keep half a gap on every
 * side. Panels reach the outer edges of the layer, keep half a gap on their
 * inner left and top edges, and keep half a gap on their inner right and bottom
 * edges only where a 3D view lies beyond. Two panels side by side are then half
 * a gap apart, and a panel and a 3D view a full gap apart.
 *
 * @param placement Area to measure.
 * @param placements Every area in the layout.
 * @param gapPx Full separator gap between panes in CSS pixels.
 * @returns Insets for the four sides.
 */
export function areaPlacementPixelInsets(
  placement: AreaLeafPlacement,
  placements: readonly AreaLeafPlacement[],
  gapPx: number,
): AreaPixelInsets {
  const uniform = areaPixelInsetsUniform(gapPx);
  if (!areaPayloadIsPanel(placement.payload)) return uniform;
  const rect = placement.rect;
  return {
    left: rect.x > 0 && !areaNumbersNearlyEqual(rect.x, 0) ? uniform.left : 0,
    top: rect.y > 0 && !areaNumbersNearlyEqual(rect.y, 0) ? uniform.top : 0,
    right: areaViewBeyondRight(rect, placements) ? uniform.right : 0,
    bottom: areaViewBeyondBottom(rect, placements) ? uniform.bottom : 0,
  };
}

/**
 * Tells whether a 3D view touches the right edge of a rect.
 *
 * @param rect Area rect.
 * @param placements Every area in the layout.
 * @returns True when a 3D view starts at the right edge and overlaps it.
 */
function areaViewBeyondRight(rect: AreaRect, placements: readonly AreaLeafPlacement[]): boolean {
  const right = areaRectRight(rect);
  return placements.some(
    (other) =>
      !areaPayloadIsPanel(other.payload) &&
      areaNumbersNearlyEqual(other.rect.x, right) &&
      areaSpansOverlap(rect.y, areaRectBottom(rect), other.rect.y, areaRectBottom(other.rect)),
  );
}

/**
 * Tells whether a 3D view touches the bottom edge of a rect.
 *
 * @param rect Area rect.
 * @param placements Every area in the layout.
 * @returns True when a 3D view starts at the bottom edge and overlaps it.
 */
function areaViewBeyondBottom(rect: AreaRect, placements: readonly AreaLeafPlacement[]): boolean {
  const bottom = areaRectBottom(rect);
  return placements.some(
    (other) =>
      !areaPayloadIsPanel(other.payload) &&
      areaNumbersNearlyEqual(other.rect.y, bottom) &&
      areaSpansOverlap(rect.x, areaRectRight(rect), other.rect.x, areaRectRight(other.rect)),
  );
}

/**
 * Tells whether two open spans overlap by more than the layout tolerance.
 *
 * @param start First span start.
 * @param end First span end.
 * @param otherStart Second span start.
 * @param otherEnd Second span end.
 * @returns True when the spans overlap.
 */
function areaSpansOverlap(start: number, end: number, otherStart: number, otherEnd: number): boolean {
  const overlap = Math.min(end, otherEnd) - Math.max(start, otherStart);
  return overlap > 0 && !areaNumbersNearlyEqual(overlap, 0);
}
