/** Counts area layout geometry changes across every area layout. */
let areaLayoutGeometryRevisionValue = 0;

/**
 * Returns a number that changes whenever any area layout moves, resizes, shows,
 * hides, adds or removes a pane container. Readers compare it with the value
 * they saw last to skip re-measuring the DOM on frames where nothing moved.
 *
 * @returns Current revision.
 */
export function areaLayoutGeometryRevision(): number {
  return areaLayoutGeometryRevisionValue;
}

/** Records that an area layout changed pane container geometry. */
export function areaLayoutGeometryChanged(): void {
  areaLayoutGeometryRevisionValue++;
}
