import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { EditorWindow } from '@/editor/window/editor_window.js';
import { EditorInputBridge } from '@/editor/window/editor_input_bridge.js';
import type { EditorServices } from '@/editor/window/editor_services.js';
import { TransformMode } from '@/types/transform_mode.js';
import { VrPointerDriver, VR_POINTER_CAMERA_FOV, type VrPointerSurface } from '@/vr/pointer/vr_pointer_driver.js';
import { vrPointerShieldFind } from '@/vr/pointer/vr_pointer_surface_viewport.js';

/**
 * Builds minimal services that record multi-select modifier queries from tools.
 *
 * @param onClickSelection Called when object click selection runs.
 * @returns Stub services.
 */
function createServices(
  onClickSelection: (clientX: number, clientY: number, additive: boolean, toggle: boolean) => void,
): EditorServices {
  return {
    getTransformTargets: () => [],
    forEachSelectedObject: () => [],
    getSelectedCount: () => 0,
    getTransformPivot: () => new THREE.Vector3(),
    getSelectedSegmentsAveragePosition: () => ({ x: 0, y: 0 }),
    isSnapping: () => false,
    getGridSnap: () => 1,
    getAngleSnap: () => 15,
    screenPointToGrid: (x, y) => ({ x, y }),
    gridPointToScreen: (x, y) => ({ x, y }),
    getActiveCamera: () => null,
    getActivePickElement: () => null,
    resolveInteractiveViewportAtClientPoint: () => null,
    resolveFirstInteractiveViewportInDocument: () => null,
    getInteractiveViewportPickElements: () => [],
    beginSingleUseDrag: () => false,
    applySingleUsePointerMove: () => {},
    isTransformDragActive: () => false,
    isPermanentGizmoHandleDragActive: () => false,
    handleModalKeyDown: () => false,
    commitActiveTransformDrag: () => {},
    cancelActiveTransformDrag: () => {},
    pinExclusiveViewportDomain: () => {},
    pinExclusiveViewport: () => {},
    clearExclusiveViewport: () => {},
    pickObjectStackAtClientPoint: () => [],
    clearObjectSelection: () => {},
    applyObjectClickSelectionAtClientPoint: onClickSelection,
    tryBeginPermanentGizmoDragFromEditorPointer: () => false,
    probePermanentGizmoUnderPointer: () => false,
    updateBoundsHoverAtClientPoint: () => {},
    clearBoundsHoverAtClientPoint: () => {},
    enterFaceSelectionMode: () => {},
    leaveFaceSelectionMode: () => {},
    beginFaceSelectPointerDown: () => false,
    continueFaceSelectPointerMove: () => {},
    endFaceSelectPointerUp: () => {},
    isFaceSelectStrokeActive: () => false,
    hasFaceSelection: () => false,
    beginFaceUvTransform: () => false,
    updateFaceUvTransform: () => {},
    endFaceUvTransform: () => false,
    cancelFaceUvTransform: () => {},
    isFaceUvTransformActive: () => false,
    isGridAlignPickArmed: () => false,
    disarmGridAlignPick: () => undefined,
    tryGridAlignPickAtPointer: () => false,
    updateGridAlignHoverAtPointer: () => undefined,
    isEditModeActive: () => false,
    beginEditSelectPointerDown: () => false,
    setWidgetMode: () => {},
    getWidgetMode: () => TransformMode.BOUNDS,
    refreshGizmoPresentation: () => {},
    setStatusMessage: () => {},
    registerUndo: () => {},
    discardUndo: () => {},
    publishTransformDragVisualEnd: () => {},
    getLastPointerClientPosition: () => null,
    isShiftPressed: () => false,
    isCtrlPressed: () => false,
    isAltPressed: () => false,
    isModifierPressed: () => false,
    handleGlobalKeyDown: () => false,
    isNavigationBlockingTools: () => false,
  };
}

/**
 * Builds fixed content bounds for hit tests.
 *
 * @param element Element to mock.
 * @param size Square size in CSS pixels.
 */
function mockContentBounds(element: HTMLElement, size: number): void {
  element.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: size,
      bottom: size,
      width: size,
      height: size,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

/**
 * Builds a laser surface over a viewport element with a real camera.
 *
 * @param element Viewport content element.
 * @returns Surface and its camera.
 */
function surfaceFor(element: HTMLElement): { surface: VrPointerSurface; camera: THREE.PerspectiveCamera } {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 100);
  const surface: VrPointerSurface = {
    element: () => element,
    shield: () => vrPointerShieldFind(element.ownerDocument),
    camera: () => camera,
    place: (position, quaternion, fov) => {
      camera.position.copy(position);
      camera.quaternion.copy(quaternion);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
    },
  };
  return { surface, camera };
}

describe('VR laser through the editor input bridge', () => {
  let host: HTMLElement;
  let viewportContent: HTMLElement;
  let editor: EditorWindow;
  let bridge: EditorInputBridge;
  const origin = new THREE.Vector3(0, 1.2, 0);
  const forward = new THREE.Vector3(0, 0, -1);

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    viewportContent = document.createElement('div');
    document.body.appendChild(viewportContent);
    mockContentBounds(viewportContent, 400);
    editor = new EditorWindow();
    bridge = new EditorInputBridge(editor);
  });

  afterEach(() => {
    bridge.uninstall();
    host.remove();
    viewportContent.remove();
  });

  it('clicks the editor at the screen center the laser camera looks through', () => {
    const clickSelection = vi.fn();
    editor.setServices(createServices(clickSelection));
    editor.validateTools();
    editor.userSwitchToBoundsTool();
    bridge.install(host);
    bridge.setExclusiveViewportRoots([viewportContent]);
    const { surface, camera } = surfaceFor(viewportContent);
    const driver = new VrPointerDriver(surface);
    expect(driver.update(origin, forward, null, 2, 0)).toBe(true);
    expect(camera.position.equals(origin)).toBe(true);
    expect(camera.getWorldDirection(new THREE.Vector3()).dot(forward)).toBeCloseTo(1);
    expect(camera.fov).toBe(VR_POINTER_CAMERA_FOV);
    driver.update(origin, forward, 0, 2, 0.01);
    expect(editor.isLeftMousePressed).toBe(true);
    driver.update(origin, forward, null, 2, 0.02);
    expect(editor.isLeftMousePressed).toBe(false);
    expect(clickSelection).toHaveBeenCalledWith(200, 200, false, false);
  });

  it('passes the workbench modifier keys (Shift adds to the selection)', () => {
    const clickSelection = vi.fn();
    editor.setServices(createServices(clickSelection));
    editor.validateTools();
    editor.userSwitchToBoundsTool();
    bridge.install(host);
    bridge.setExclusiveViewportRoots([viewportContent]);
    const driver = new VrPointerDriver(surfaceFor(viewportContent).surface);
    const shift = { shiftKey: true, ctrlKey: false, altKey: false };
    driver.update(origin, forward, 0, 2, 0, shift);
    driver.update(origin, forward, null, 2, 0.01, shift);
    expect(clickSelection.mock.calls[0]?.[2]).toBe(true);
  });

  it('keeps a wobbly click in place and drags along the projected laser point', () => {
    editor.setServices(createServices(() => undefined));
    editor.validateTools();
    editor.userSwitchToBoundsTool();
    bridge.install(host);
    bridge.setExclusiveViewportRoots([viewportContent]);
    const moves: { x: number; y: number }[] = [];
    document.addEventListener('pointermove', (event) => moves.push({ x: event.clientX, y: event.clientY }), true);
    const driver = new VrPointerDriver(surfaceFor(viewportContent).surface);
    driver.update(origin, forward, 0, 2, 0);
    const pressMoves = moves.length;
    const wobble = new THREE.Vector3(0.002, 0, -1).normalize();
    driver.update(origin, wobble, 0, 2, 0.01);
    expect(moves.length).toBe(pressMoves);
    const right = new THREE.Vector3(0.2, 0, -1).normalize();
    driver.update(origin, right, 0, 2, 0.02);
    const last = moves.at(-1);
    expect(last?.x ?? 0).toBeGreaterThan(240);
    expect(last?.y ?? 0).toBeCloseTo(200, 0);
    expect(editor.mousePosition.x).toBeGreaterThan(200);
    driver.cancel();
    expect(editor.isLeftMousePressed).toBe(false);
  });
});
