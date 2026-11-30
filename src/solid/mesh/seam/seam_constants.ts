/**
 * Largest distance a corner of one output polygon may lie from another
 * polygon's edge and still be inserted into that edge, closing the crack a
 * T-junction would draw.
 */
export const SEAM_CORNER_ON_EDGE_DISTANCE = 0.001;

/** Edge length of one corner grid cell in solid model units. */
export const SEAM_CORNER_CELL_SIZE = 0.5;

/**
 * Smallest sine of the turn angle at a polygon vertex for it to count as a real
 * corner rather than a point along a straight edge.
 */
export const SEAM_CORNER_MINIMUM_TURN_SINE = 1e-7;

/**
 * Offset of the corner grid from the world origin. Editor geometry snaps to
 * round coordinates, so an odd offset keeps most corners away from cell
 * boundaries and filed in a single cell.
 */
export const SEAM_CORNER_CELL_ORIGIN = 0.1372583;

/**
 * Largest ratio between a corner's distance from an edge line and its distance
 * to the nearer edge end. A corner farther off than that is a separate feature
 * near a short edge, not a point of the edge, and inserting it would fold the
 * outline. Fat-band cuts and snapped corners leave a neighbour's corner up to
 * SEAM_CORNER_ON_EDGE_DISTANCE off a long edge only a few centimetres from its
 * end, and it must still be inserted, or the edge draws a thin wedge crack.
 */
export const SEAM_CORNER_MAXIMUM_SLOPE = 0.1;

/**
 * Largest distance between two output corners that are drawn as one. The
 * compiler's fat planes let the same corner come out of different brushes up to
 * SOLID_FAT_PLANE_EPSILON apart; drawing them as one closes the hairline cracks
 * between such neighbours. Must not exceed SEAM_CORNER_ON_EDGE_DISTANCE, the
 * reach the corner grid files corners with.
 */
export const SEAM_CORNER_SNAP_DISTANCE = 0.001;

/**
 * Most times a corner moves on to the representative of its representative.
 * Bounds how far a snapped corner can travel through a chain of close corners.
 */
export const SEAM_CORNER_SNAP_STEPS = 4;

/**
 * Distance around a changed corner within which a conformed outline may change:
 * a corner can be inserted into an edge that far away, and the snapped position
 * of a corner depends on corners up to every snap step farther.
 */
export const SEAM_CHANGE_REACH = SEAM_CORNER_ON_EDGE_DISTANCE + SEAM_CORNER_SNAP_DISTANCE * SEAM_CORNER_SNAP_STEPS;
