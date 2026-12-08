import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { widgetScreenClip, widgetScreenClipPolyline } from '@/editor/widgets/screen_button/widget_screen_clip.js';
import { widgetScreenProject } from '@/editor/widgets/screen_button/widget_screen_elements.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';

/**
 * Pane rectangle at an offset: x from -2 to 2 maps to 10 to 210, y from 1 to -1
 * to 20 to 120.
 */
const RECT = { left: 10, top: 20, width: 200, height: 100, right: 210, bottom: 120, x: 10, y: 20 } as DOMRect;

/**
 * Builds a pane with a camera at Z 10 that is orthographic or perspective.
 *
 * @param perspective True for a perspective camera.
 * @returns Pane.
 */
function pane(perspective: boolean): EditorViewportPickContext {
  const pick = document.createElement('div');
  vi.spyOn(pick, 'getBoundingClientRect').mockReturnValue(RECT);
  const camera = perspective
    ? new THREE.PerspectiveCamera(53.13, 2, 0.1, 100)
    : new THREE.OrthographicCamera(-2, 2, 1, -1, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.updateMatrixWorld();
  return { camera, pickElement: pick };
}

afterEach(() => vi.restoreAllMocks());

describe('widgetScreenClip', () => {
  it('keeps a line wholly in view as it is, in client coordinates', () => {
    const segment = widgetScreenClip(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0.5, 0), pane(false));
    expect(segment).toEqual({ x0: 60, y0: 70, x1: 160, y1: 45 });
  });

  it('cuts a line at each side of the view', () => {
    const view = pane(false);
    expect(widgetScreenClip(new THREE.Vector3(0, 0, 0), new THREE.Vector3(4, 0, 0), view)).toEqual({
      x0: 110,
      y0: 70,
      x1: 210,
      y1: 70,
    });
    expect(widgetScreenClip(new THREE.Vector3(0, -3, 0), new THREE.Vector3(0, 3, 0), view)).toEqual({
      x0: 110,
      y0: 120,
      x1: 110,
      y1: 20,
    });
    expect(widgetScreenClip(new THREE.Vector3(-9, 0, 0), new THREE.Vector3(9, 0, 0), view)).toMatchObject({
      x0: 10,
      x1: 210,
    });
  });

  it('shows a line with both ends out of view that crosses it, and none that misses it', () => {
    const view = pane(false);
    expect(widgetScreenClip(new THREE.Vector3(-5, 0.5, 0), new THREE.Vector3(5, 0.5, 0), view)).not.toBeNull();
    expect(widgetScreenClip(new THREE.Vector3(-5, 3, 0), new THREE.Vector3(5, 3, 0), view)).toBeNull();
    expect(widgetScreenClip(new THREE.Vector3(3, -3, 0), new THREE.Vector3(5, 3, 0), view)).toBeNull();
    expect(widgetScreenClip(new THREE.Vector3(0, 0, 20), new THREE.Vector3(1, 0, 30), view)).toBeNull();
  });

  it('cuts a line that runs behind a perspective camera and gives finite numbers', () => {
    const view = pane(true);
    const segment = widgetScreenClip(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 20), view);
    expect(segment).not.toBeNull();
    for (const value of Object.values(segment!)) expect(Number.isFinite(value)).toBe(true);
    expect(widgetScreenClip(new THREE.Vector3(0, 0, 11), new THREE.Vector3(1, 0, 15), view)).toBeNull();
  });

  it('gives a point that is not a line no segment outside the view and a dot of no length inside it', () => {
    const view = pane(false);
    expect(widgetScreenClip(new THREE.Vector3(8, 0, 0), new THREE.Vector3(8, 0, 0), view)).toBeNull();
    const dot = widgetScreenClip(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0), view);
    expect(dot).toMatchObject({ x0: 110, y0: 70, x1: 110, y1: 70 });
  });

  it('gives each step of a polyline what a single clip gives', () => {
    const view = pane(true);
    const points = [
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(1, 1, 3),
      new THREE.Vector3(9, 0, 0),
      new THREE.Vector3(0, 0, 40),
    ];
    const steps = widgetScreenClipPolyline(points, view);
    steps.forEach((step, index) => expect(step).toEqual(widgetScreenClip(points[index]!, points[index + 1]!, view)));
  });
});

describe('widgetScreenProject', () => {
  it('projects without changing the point, and flags what is out of view', () => {
    const view = pane(false);
    const point = new THREE.Vector3(1, 0, 0);
    expect(widgetScreenProject(point, view)).toEqual({ x: 160, y: 70, visible: true });
    expect(point.toArray()).toEqual([1, 0, 0]);
    expect(widgetScreenProject(new THREE.Vector3(3, 0, 0), view).visible).toBe(false);
    expect(widgetScreenProject(new THREE.Vector3(0, 0, 0), view)).toEqual({ x: 110, y: 70, visible: true });
  });
});
