import * as THREE from 'three';
import type { GeneratorEditHost, GeneratorEditSnapSample } from '@/editor/tools/generator/generator_edit_host.js';
import type { SnapDragController } from '@/snap/session/snap_drag_controller.js';
import { gridSnapInvertedByShift } from '@/transform/snap/grid_snap_shift_precision.js';

/** What the geometry snap of point drags reads from the scene. */
export interface LayoutGeneratorEditSnapDeps {
  /** Whether the user turned snapping on. */
  getUserSnapEnabled: () => boolean;
  /** Geometry snap of the move gizmo, or null before it exists. */
  getSnapDragController?: () => SnapDragController | null;
}

/** Whether a point drag has locked its source with the snap controller. */
interface LayoutGeneratorEditSnapState {
  /** Controller the source is locked with, or null between drags. */
  controller: SnapDragController | null;
  /** World point locked as the source, at the first sample of the drag. */
  source: THREE.Vector3;
}

/**
 * Creates the parts of the edit host that land dragged points on the vertices,
 * edges and faces of the scene, with the snap kinds the toolbar has on.
 *
 * @param deps Scene services.
 * @param selected Gives the edited object, which is never a target.
 * @param orientation Gives the rotation of the X, Y and Z axis locks.
 * @returns Host parts.
 */
export function layoutGeneratorEditHostGeometrySnap(
  deps: LayoutGeneratorEditSnapDeps,
  selected: () => THREE.Object3D | null,
  orientation: () => THREE.Quaternion,
): Pick<GeneratorEditHost, 'snapPoint' | 'snapEnd'> {
  const state: LayoutGeneratorEditSnapState = { controller: null, source: new THREE.Vector3() };
  return {
    snapPoint: (sample) => layoutGeneratorEditSnapPoint(deps, state, sample, selected, orientation),
    snapEnd: () => {
      state.controller?.endTranslation();
      state.controller = null;
    },
  };
}

/**
 * Locks the drag's source on its first sample, then returns where that source
 * lands on the geometry under the pointer; later samples' sources are ignored
 * until the drag ends.
 *
 * @param deps Scene services.
 * @param state Lock of the drag in progress.
 * @param sample Pointer sample.
 * @param selected Gives the edited object.
 * @param orientation Gives the rotation of the axis locks.
 * @returns World point, or null.
 */
function layoutGeneratorEditSnapPoint(
  deps: LayoutGeneratorEditSnapDeps,
  state: LayoutGeneratorEditSnapState,
  sample: GeneratorEditSnapSample,
  selected: () => THREE.Object3D | null,
  orientation: () => THREE.Quaternion,
): THREE.Vector3 | null {
  const controller = deps.getSnapDragController?.() ?? null;
  if (!controller) return null;
  if (state.controller !== controller) {
    const edited = selected();
    controller.beginPointTranslation(edited ? [edited] : [], sample.source);
    state.controller = controller;
    state.source = sample.source.clone();
  }
  const delta = controller.resolveTranslation({
    camera: sample.pane.camera,
    pickElement: sample.pane.pickElement,
    clientX: sample.clientX,
    clientY: sample.clientY,
    modalAxis: sample.axis,
    handleAxis: null,
    handleOrientation: new THREE.Quaternion(),
    keyboardOrientation: orientation(),
    masterEnabled: gridSnapInvertedByShift(deps.getUserSnapEnabled(), sample.invert),
  });
  return delta ? state.source.clone().add(delta) : null;
}
