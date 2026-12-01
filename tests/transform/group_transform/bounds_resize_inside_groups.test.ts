import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Theme } from '@/theme.js';
import { ControllerBoundsDrag } from '@/transform/bounds/controller_bounds_drag.js';
import { BuilderOrientedBounds, DataOrientedBounds } from '@/transform/bounds/builder_oriented_bounds.js';
import { getBoundsFaceLocalNormal, getAllBoundsFaces } from '@/transform/bounds/builder_oriented_bounds.js';
import { TransformDragSession } from '@/transform/core/session_transform_drag.js';
import { TransformExecutor } from '@/transform/core/transform_executor.js';
import { GizmoRaycaster } from '@/transform/gizmo/gizmo_raycaster.js';
import { GizmoTransform } from '@/transform/gizmo/gizmo_transform.js';
import { GridSnap } from '@/transform/snap/grid_snap.js';
import { BoundsFace } from '@/types/bounds_face.js';
import { transformModalApplyBoundsResizeNumeric } from '@/transform/modal/transform_modal_apply_bounds.js';
import {
  GroupTransformChain,
  groupTransformBuildChain,
  groupTransformChains,
  groupTransformCreateBrushMesh,
  groupTransformProjectionRange,
  groupTransformWorldVertices,
} from './group_transform_fixture.js';

/** World tolerance for face positions after a resize. */
const FACE_TOLERANCE = 1e-9;

/** Face travels the tests drag every handle by (grow and shrink). */
const FACE_TRAVELS = [0.75, -0.5];

/** World extents of a mesh along the three start-bounds axes. */
interface BoundsAxisRanges {
  axes: THREE.Vector3[];
  ranges: Array<{ min: number; max: number }>;
}

/**
 * Measures a mesh's world vertex range along each start-bounds axis.
 *
 * @param mesh Mesh to measure.
 * @param bounds Start bounds giving the axes.
 * @returns Axes and ranges.
 */
function measureBoundsAxisRanges(mesh: THREE.Mesh, bounds: DataOrientedBounds): BoundsAxisRanges {
  const axes = [BoundsFace.POS_X, BoundsFace.POS_Y, BoundsFace.POS_Z].map((face) =>
    getBoundsFaceLocalNormal(face).applyQuaternion(bounds.quaternion).normalize(),
  );
  const vertices = groupTransformWorldVertices(mesh);
  return { axes, ranges: axes.map((axis) => groupTransformProjectionRange(vertices, axis)) };
}

/**
 * Returns the bounds axis index (0 x, 1 y, 2 z) and sign of a face.
 *
 * @param face Bounds face.
 * @returns Axis index and +1 / -1 outward sign.
 */
function faceAxisAndSign(face: BoundsFace): { axisIndex: number; sign: number } {
  const normal = getBoundsFaceLocalNormal(face);
  const axisIndex = Math.abs(normal.x) > 0.5 ? 0 : Math.abs(normal.y) > 0.5 ? 1 : 2;
  return { axisIndex, sign: normal.getComponent(axisIndex) };
}

/**
 * Asserts the opposite face stayed, the dragged face travelled, and the two
 * side axes did not move (the brush did not translate).
 *
 * @param before Ranges before the resize.
 * @param after Ranges after the resize, measured on the same axes.
 * @param face Dragged face.
 * @param travel World travel of the dragged face.
 */
function expectOneSidedResize(
  before: BoundsAxisRanges,
  after: BoundsAxisRanges,
  face: BoundsFace,
  travel: number,
): void {
  const { axisIndex, sign } = faceAxisAndSign(face);
  before.ranges.forEach((range, index) => {
    const resized = after.ranges[index]!;
    if (index !== axisIndex) {
      expect(Math.abs(resized.min - range.min)).toBeLessThan(FACE_TOLERANCE);
      expect(Math.abs(resized.max - range.max)).toBeLessThan(FACE_TOLERANCE);
      return;
    }
    const fixedBefore = sign > 0 ? range.min : range.max;
    const fixedAfter = sign > 0 ? resized.min : resized.max;
    const draggedBefore = sign > 0 ? range.max : range.min;
    const draggedAfter = sign > 0 ? resized.max : resized.min;
    expect(Math.abs(fixedAfter - fixedBefore)).toBeLessThan(FACE_TOLERANCE);
    expect(Math.abs(draggedAfter - (draggedBefore + sign * travel))).toBeLessThan(FACE_TOLERANCE);
  });
}

/**
 * Builds a bounds drag controller with snap off.
 *
 * @returns Controller and its session.
 */
function createBoundsDrag(): { controller: ControllerBoundsDrag; session: TransformDragSession } {
  const session = new TransformDragSession();
  const executor = new TransformExecutor(new GridSnap(false, 1));
  const controller = new ControllerBoundsDrag(session, new GizmoTransform(Theme), new GizmoRaycaster(), executor);
  return { controller, session };
}

/**
 * Drags one handle of a single brush inside a chain through the bounds
 * controller and checks the result.
 *
 * @param chain Group chain.
 * @param face Handle face.
 * @param travel Face travel along its outward normal.
 */
function resizeOneHandleInsideChain(chain: GroupTransformChain, face: BoundsFace, travel: number): void {
  const { innermost } = groupTransformBuildChain(chain);
  const mesh = groupTransformCreateBrushMesh(innermost, new THREE.Vector3(1.25, -0.75, 2.5));
  const { controller, session } = createBoundsDrag();
  session.snapshotPreDragState([mesh]);
  session.startBounds = new BuilderOrientedBounds().buildFromMeshes([mesh]);
  session.activeBoundsFace = face;
  const before = measureBoundsAxisRanges(mesh, session.startBounds!);
  controller.applyResizeDelta([mesh], travel);
  const after = measureBoundsAxisRanges(mesh, session.startBounds!);
  expectOneSidedResize(before, after, face, travel);
}

describe('Bounds resize inside transformed groups', () => {
  groupTransformChains().forEach((chain) => {
    it(`keeps the opposite face fixed for every handle (${chain.name})`, () => {
      getAllBoundsFaces().forEach((face) => {
        FACE_TRAVELS.forEach((travel) => resizeOneHandleInsideChain(chain, face, travel));
      });
    });
  });

  it('matches the world-root result for a brush at the scene root', () => {
    const scene = new THREE.Scene();
    const mesh = groupTransformCreateBrushMesh(scene, new THREE.Vector3(1.25, -0.75, 2.5));
    const { controller, session } = createBoundsDrag();
    session.snapshotPreDragState([mesh]);
    session.startBounds = new BuilderOrientedBounds().buildFromMeshes([mesh]);
    session.activeBoundsFace = BoundsFace.NEG_Y;
    const before = measureBoundsAxisRanges(mesh, session.startBounds!);
    controller.applyResizeDelta([mesh], 1.5);
    expectOneSidedResize(before, measureBoundsAxisRanges(mesh, session.startBounds!), BoundsFace.NEG_Y, 1.5);
  });

  it('keeps the opposite face fixed for a typed resize inside nested groups', () => {
    const chain = groupTransformChains().find((candidate) => candidate.poses.length === 3)!;
    const { innermost } = groupTransformBuildChain(chain);
    const mesh = groupTransformCreateBrushMesh(innermost, new THREE.Vector3(-0.5, 2, 1));
    const startBounds = new BuilderOrientedBounds().buildFromMeshes([mesh])!;
    const before = measureBoundsAxisRanges(mesh, startBounds);
    const positions = new Map([[mesh as THREE.Object3D, mesh.position.clone()]]);
    const scales = new Map([[mesh as THREE.Object3D, mesh.scale.clone()]]);
    transformModalApplyBoundsResizeNumeric([mesh], positions, scales, startBounds, BoundsFace.POS_Z, 2);
    expectOneSidedResize(before, measureBoundsAxisRanges(mesh, startBounds), BoundsFace.POS_Z, 2);
  });
});

describe('Multi-brush bounds resize inside transformed groups', () => {
  it('scales two brushes in a moved, scaled, quarter-turned group from the fixed selection face', () => {
    const scene = new THREE.Scene();
    const group = new THREE.Group();
    group.position.set(-107, 0, 39);
    group.rotation.set(0, Math.PI / 2, 0);
    group.scale.set(2, 2, 2);
    scene.add(group);
    const first = groupTransformCreateBrushMesh(group, new THREE.Vector3(0, 0, 0));
    const second = groupTransformCreateBrushMesh(group, new THREE.Vector3(1.5, 0.5, -2));
    const meshes = [first, second];
    const { controller, session } = createBoundsDrag();
    session.snapshotPreDragState(meshes);
    session.startBounds = new BuilderOrientedBounds().buildFromMeshes(meshes);
    session.activeBoundsFace = BoundsFace.POS_X;
    const selectionBefore = new THREE.Box3().setFromObject(group);
    controller.applyResizeDelta(meshes, 2);
    const selectionAfter = new THREE.Box3().setFromObject(group);
    expect(selectionAfter.min.x).toBeCloseTo(selectionBefore.min.x, 6);
    expect(selectionAfter.max.x).toBeCloseTo(selectionBefore.max.x + 2, 6);
    expect(selectionAfter.min.y).toBeCloseTo(selectionBefore.min.y, 6);
    expect(selectionAfter.max.z).toBeCloseTo(selectionBefore.max.z, 6);
  });
});
