import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { layoutGeneratorEditHostGeometrySnap } from '@/layout/setup/layout_generator_edit_snap.js';
import { SnapPolicy } from '@/snap/policy/snap_policy.js';
import { snapProjectWorldToPixels } from '@/snap/query/snap_screen_project.js';
import { SnapDragController } from '@/snap/session/snap_drag_controller.js';
import { GridSnap } from '@/transform/snap/grid_snap.js';
import { TransformModalAxis } from '@/transform/modal/transform_modal_axis.js';
import type { GeneratorEditSnapSample } from '@/editor/tools/generator/generator_edit_host.js';

/** Width and height of the test pane in pixels. */
const VIEW_SIZE = 200;

/** Corners of the target triangle. */
const CORNERS = [new THREE.Vector3(-2, -1, 0), new THREE.Vector3(2, -1, 0), new THREE.Vector3(0, 2, 0)] as const;

/**
 * Builds a scene with a target triangle and an edited box, the snap kinds
 * given, and the host parts under test.
 *
 * @param kinds Snap kinds turned on.
 * @param kinds.vertex Vertex snapping.
 * @param kinds.edge Edge snapping.
 * @param kinds.face Face snapping.
 * @param user Whether the user turned snapping on.
 * @returns Scene parts.
 */
function snapScene(kinds: { vertex?: boolean; edge?: boolean; face?: boolean }, user = true) {
  const world = new THREE.Group();
  const target = triangle(CORNERS[0], CORNERS[1], CORNERS[2]);
  const edited = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4));
  edited.position.set(-3, 3, 0);
  world.add(target, edited);
  world.updateMatrixWorld(true);
  const policy = new SnapPolicy();
  policy.setVertexEnabled(kinds.vertex === true);
  policy.setEdgeEnabled(kinds.edge === true);
  policy.setFaceEnabled(kinds.face === true);
  const controller = new SnapDragController(
    policy,
    new GridSnap(user, 1),
    () => world,
    () => null,
  );
  const state = { user, controller: controller as SnapDragController | null };
  const host = layoutGeneratorEditHostGeometrySnap(
    { getUserSnapEnabled: () => state.user, getSnapDragController: () => state.controller },
    () => edited,
    () => new THREE.Quaternion(),
  );
  return { world, target, edited, host, state, camera: frontCamera(), pick: pickElement() };
}

/**
 * Builds a snap policy with the given kinds turned on.
 *
 * @param kinds Snap kinds turned on.
 * @param kinds.vertex Vertex snapping.
 * @param kinds.edge Edge snapping.
 * @param kinds.face Face snapping.
 * @returns Policy.
 */
function snapPolicy(kinds: { vertex?: boolean; edge?: boolean; face?: boolean }): SnapPolicy {
  const policy = new SnapPolicy();
  policy.setVertexEnabled(kinds.vertex === true);
  policy.setEdgeEnabled(kinds.edge === true);
  policy.setFaceEnabled(kinds.face === true);
  return policy;
}

/**
 * Builds a pointer sample aimed at a world point.
 *
 * @param scene Scene parts.
 * @param scene.camera Camera.
 * @param scene.pick Pane pick surface.
 * @param aim World point under the pointer.
 * @param source World point being placed.
 * @param extra Axis lock and Shift.
 * @returns Sample.
 */
function sample(
  scene: { camera: THREE.Camera; pick: HTMLElement },
  aim: THREE.Vector3,
  source: THREE.Vector3,
  extra: Partial<Pick<GeneratorEditSnapSample, 'axis' | 'invert'>> = {},
): GeneratorEditSnapSample {
  const pixels = snapProjectWorldToPixels(aim, scene.camera, VIEW_SIZE, VIEW_SIZE, new THREE.Vector2());
  if (!pixels) throw new Error('aim is behind the camera');
  return {
    pane: { camera: scene.camera, pickElement: scene.pick },
    clientX: pixels.x,
    clientY: pixels.y,
    source,
    axis: extra.axis ?? TransformModalAxis.None,
    invert: extra.invert ?? false,
  };
}

describe('path point drags land on scene geometry', () => {
  it('puts the dragged point exactly on a vertex in reach', () => {
    const scene = snapScene({ vertex: true });
    const near = CORNERS[1].clone().add(new THREE.Vector3(0.05, 0.05, 0));
    const landed = scene.host.snapPoint(sample(scene, near, new THREE.Vector3(0, 3, 0)));
    expect(landed?.toArray()).toEqual(CORNERS[1].toArray());
  });

  it('slides the point along an edge in reach', () => {
    const scene = snapScene({ edge: true });
    const aim = new THREE.Vector3(0.7, -1.05, 0);
    const landed = scene.host.snapPoint(sample(scene, aim, new THREE.Vector3(0, 3, 0)));
    expect(landed?.y).toBeCloseTo(-1, 5);
    expect(landed?.x).toBeCloseTo(0.7, 1);
  });

  it('lands the point on a face under the pointer', () => {
    const scene = snapScene({ face: true });
    const landed = scene.host.snapPoint(sample(scene, new THREE.Vector3(0.1, 0.2, 0), new THREE.Vector3(0, 0, 5)));
    expect(landed?.z).toBeCloseTo(0, 5);
  });

  it('gives nothing while snapping is off, and Shift turns it on for the drag', () => {
    const scene = snapScene({ vertex: true }, false);
    const source = new THREE.Vector3(0, 3, 0);
    expect(scene.host.snapPoint(sample(scene, CORNERS[0], source))).toBeNull();
    const landed = scene.host.snapPoint(sample(scene, CORNERS[0], source, { invert: true }));
    expect(landed?.toArray()).toEqual(CORNERS[0].toArray());
  });

  it('gives nothing while Shift turns snapping off', () => {
    const scene = snapScene({ vertex: true });
    expect(scene.host.snapPoint(sample(scene, CORNERS[0], new THREE.Vector3(), { invert: true }))).toBeNull();
  });

  it('gives nothing with no snap kind turned on', () => {
    const scene = snapScene({});
    expect(scene.host.snapPoint(sample(scene, CORNERS[0], new THREE.Vector3()))).toBeNull();
  });

  it('never snaps to the edited object itself', () => {
    const scene = snapScene({ vertex: true });
    const corner = new THREE.Vector3(-2.8, 3.2, 0.2);
    expect(scene.host.snapPoint(sample(scene, corner, new THREE.Vector3(0, 0, 0)))).toBeNull();
  });

  it('keeps the point on a locked axis, moving it only as far as the vertex along it', () => {
    const scene = snapScene({ vertex: true });
    const source = new THREE.Vector3(0, 3, 0);
    const landed = scene.host.snapPoint(sample(scene, CORNERS[1], source, { axis: TransformModalAxis.X }));
    expect(landed?.toArray()).toEqual([2, 3, 0]);
  });

  it('gives nothing without the move gizmo snap', () => {
    const scene = snapScene({ vertex: true });
    scene.state.controller = null;
    expect(scene.host.snapPoint(sample(scene, CORNERS[0], new THREE.Vector3()))).toBeNull();
    expect(() => scene.host.snapEnd()).not.toThrow();
  });

  it('locks the source once per drag, so a new drag starts from its own point', () => {
    const scene = snapScene({ vertex: true });
    const first = scene.host.snapPoint(
      sample(scene, CORNERS[0], new THREE.Vector3(0, 3, 0), { axis: TransformModalAxis.X }),
    );
    expect(first?.toArray()).toEqual([-2, 3, 0]);
    const same = scene.host.snapPoint(
      sample(scene, CORNERS[0], new THREE.Vector3(9, 9, 9), { axis: TransformModalAxis.X }),
    );
    expect(same?.toArray()).toEqual([-2, 3, 0]);
    scene.host.snapEnd();
    const next = scene.host.snapPoint(
      sample(scene, CORNERS[0], new THREE.Vector3(0, 1, 0), { axis: TransformModalAxis.X }),
    );
    expect(next?.toArray()).toEqual([-2, 1, 0]);
  });

  it('never gives a point that is not finite', () => {
    const scene = snapScene({ vertex: true, edge: true, face: true });
    for (const aim of [...CORNERS, new THREE.Vector3(0, 0, 0), new THREE.Vector3(3.9, 3.9, 0)]) {
      const landed = scene.host.snapPoint(sample(scene, aim, new THREE.Vector3(1, 1, 1)));
      scene.host.snapEnd();
      expect(landed === null || landed.toArray().every(Number.isFinite)).toBe(true);
    }
  });
});

/**
 * Builds a one-sided triangle mesh.
 *
 * @param first First corner.
 * @param second Second corner.
 * @param third Third corner.
 * @returns Mesh.
 */
function triangle(first: THREE.Vector3, second: THREE.Vector3, third: THREE.Vector3): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [first, second, third].flatMap((each) => each.toArray()),
      3,
    ),
  );
  geometry.setIndex([0, 1, 2]);
  geometry.computeBoundingSphere();
  return new THREE.Mesh(geometry);
}

/**
 * Orthographic camera looking down the negative Z axis.
 *
 * @returns Camera.
 */
function frontCamera(): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 40);
  camera.position.set(0, 0, 12);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return camera;
}

/**
 * Pane pick surface 200 pixels square at the top left of the page.
 *
 * @returns Element.
 */
function pickElement(): HTMLElement {
  const element = document.createElement('div');
  element.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: VIEW_SIZE,
      height: VIEW_SIZE,
      right: VIEW_SIZE,
      bottom: VIEW_SIZE,
      x: 0,
      y: 0,
    }) as DOMRect;
  Object.defineProperty(element, 'clientWidth', { value: VIEW_SIZE });
  Object.defineProperty(element, 'clientHeight', { value: VIEW_SIZE });
  return element;
}
