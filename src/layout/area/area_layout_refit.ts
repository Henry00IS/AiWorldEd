import { listAreaLeafPlacements } from '@/layout/area/area_layout_tree.js';
import type { AreaLeafPlacement } from '@/layout/area/area_leaf_placement.js';
import { areaPayloadIsPanel } from '@/layout/area/area_pixel_insets.js';
import { areaNumbersNearlyEqual, createUnitAreaRect, type AreaRect } from '@/layout/area/area_rect.js';
import { rebuildAreaTreeFromPlacements } from '@/layout/area/area_tree_rebuild.js';
import type { AreaTreeNode } from '@/layout/area/area_tree_node.js';

/** Size in CSS pixels that a layout is laid out for. */
export interface AreaLayoutSize {
  width: number;
  height: number;
}

/** One axis of a placement: where it starts and how far it reaches. */
interface AreaRefitSpan {
  start: number;
  end: number;
  panel: boolean;
}

/** Maps a normalized position along one axis to its refitted position. */
type AreaRefitAxisMap = (value: number) => number;

/**
 * Refits a layout tree laid out for one size to another size. Bands of the
 * layout that hold only panels keep their width or height in pixels, and the
 * bands that hold 3D views share what is left, keeping their proportions.
 * Returns the same tree when nothing has to move.
 *
 * @param root Layout tree.
 * @param from Size the tree is laid out for.
 * @param to New size.
 * @returns Refitted tree, or `root` when no band keeps a fixed size.
 */
export function refitAreaTree(root: AreaTreeNode, from: AreaLayoutSize, to: AreaLayoutSize): AreaTreeNode {
  const placements = listAreaLeafPlacements(root);
  const mapX = areaRefitAxisMap(placements, 'x', from.width, to.width);
  const mapY = areaRefitAxisMap(placements, 'y', from.height, to.height);
  if (!mapX && !mapY) return root;
  const identity: AreaRefitAxisMap = (value) => value;
  const refitted = placements.map((placement) => ({
    payload: placement.payload,
    rect: areaRefitRect(placement.rect, mapX ?? identity, mapY ?? identity),
  }));
  return rebuildAreaTreeFromPlacements(refitted, createUnitAreaRect());
}

/**
 * Builds the position map for one axis, or null when every band scales.
 *
 * @param placements Every area in the layout.
 * @param axis Axis to refit.
 * @param from Old size along the axis in pixels.
 * @param to New size along the axis in pixels.
 * @returns Position map, or null when positions stay as they are.
 */
function areaRefitAxisMap(
  placements: readonly AreaLeafPlacement[],
  axis: 'x' | 'y',
  from: number,
  to: number,
): AreaRefitAxisMap | null {
  if (!(from > 0) || !(to > 0) || from === to) return null;
  const spans = placements.map((placement) => areaRefitSpan(placement, axis));
  const cuts = areaRefitCuts(spans);
  const fixed = cuts.slice(1).map((cut, index) => areaRefitBandFixed(spans, cuts[index]!, cut));
  const fixedPx = fixed.reduce(
    (sum, isFixed, index) => sum + (isFixed ? (cuts[index + 1]! - cuts[index]!) * from : 0),
    0,
  );
  if (fixedPx <= 0 || from - fixedPx <= 0 || to - fixedPx <= 0) return null;
  const scale = (to - fixedPx) / (from - fixedPx);
  const moved = areaRefitCutsMove(cuts, fixed, from, to, scale);
  return (value) => moved[areaRefitNearestCut(cuts, value)]!;
}

/**
 * Reads one axis of a placement.
 *
 * @param placement Area placement.
 * @param axis Axis to read.
 * @returns Span along the axis.
 */
function areaRefitSpan(placement: AreaLeafPlacement, axis: 'x' | 'y'): AreaRefitSpan {
  const start = axis === 'x' ? placement.rect.x : placement.rect.y;
  const size = axis === 'x' ? placement.rect.width : placement.rect.height;
  return { start, end: start + size, panel: areaPayloadIsPanel(placement.payload) };
}

/**
 * Lists the distinct edge positions along an axis, sorted, from 0 to 1.
 *
 * @param spans Spans of every area.
 * @returns Sorted cut positions.
 */
function areaRefitCuts(spans: readonly AreaRefitSpan[]): number[] {
  const sorted = [0, 1, ...spans.flatMap((span) => [span.start, span.end])].sort((a, b) => a - b);
  const cuts: number[] = [];
  for (const value of sorted) {
    if (cuts.length === 0 || !areaNumbersNearlyEqual(cuts[cuts.length - 1]!, value)) cuts.push(value);
  }
  return cuts;
}

/**
 * Tells whether a band between two cuts holds only panels.
 *
 * @param spans Spans of every area.
 * @param start Band start.
 * @param end Band end.
 * @returns True when at least one area covers the band and every one of them is
 *   a panel.
 */
function areaRefitBandFixed(spans: readonly AreaRefitSpan[], start: number, end: number): boolean {
  const covering = spans.filter((span) => {
    const overlap = Math.min(span.end, end) - Math.max(span.start, start);
    return overlap > 0 && !areaNumbersNearlyEqual(overlap, 0);
  });
  return covering.length > 0 && covering.every((span) => span.panel);
}

/**
 * Places the cuts for the new size: fixed bands keep their pixels and the other
 * bands scale.
 *
 * @param cuts Old cut positions.
 * @param fixed Whether each band keeps its pixels.
 * @param from Old size in pixels.
 * @param to New size in pixels.
 * @param scale Factor for the bands that scale.
 * @returns New cut positions, ending exactly at 1.
 */
function areaRefitCutsMove(
  cuts: readonly number[],
  fixed: readonly boolean[],
  from: number,
  to: number,
  scale: number,
): number[] {
  const moved = [0];
  let pixels = 0;
  for (let index = 0; index < fixed.length; index++) {
    const bandPx = (cuts[index + 1]! - cuts[index]!) * from;
    pixels += fixed[index] ? bandPx : bandPx * scale;
    moved.push(pixels / to);
  }
  moved[moved.length - 1] = 1;
  return moved;
}

/**
 * Finds the index of the cut closest to a position.
 *
 * @param cuts Sorted cut positions.
 * @param value Position.
 * @returns Index of the nearest cut.
 */
function areaRefitNearestCut(cuts: readonly number[], value: number): number {
  let best = 0;
  for (let index = 1; index < cuts.length; index++) {
    if (Math.abs(cuts[index]! - value) < Math.abs(cuts[best]! - value)) best = index;
  }
  return best;
}

/**
 * Moves a rect's edges through the axis maps.
 *
 * @param rect Normalized rect.
 * @param mapX Map for x positions.
 * @param mapY Map for y positions.
 * @returns Refitted rect.
 */
function areaRefitRect(rect: AreaRect, mapX: AreaRefitAxisMap, mapY: AreaRefitAxisMap): AreaRect {
  const x = mapX(rect.x);
  const y = mapY(rect.y);
  return { x, y, width: mapX(rect.x + rect.width) - x, height: mapY(rect.y + rect.height) - y };
}
