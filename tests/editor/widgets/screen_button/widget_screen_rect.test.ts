import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { widgetScreenPass, widgetScreenRect } from '@/editor/widgets/screen_button/widget_screen_rect.js';
import { widgetScreenClip, widgetScreenClipPolyline } from '@/editor/widgets/screen_button/widget_screen_clip.js';

/**
 * Returns a pick surface 200 by 100 pixels at (10, 20) that counts its
 * measurements.
 *
 * @returns Element and its measuring spy.
 */
function surface() {
  const element = document.createElement('div');
  const measure = vi.spyOn(element, 'getBoundingClientRect').mockImplementation(() => new DOMRect(10, 20, 200, 100));
  return { element, measure };
}

/**
 * Returns an orthographic camera looking down -Z at a 4 by 2 view.
 *
 * @returns Camera.
 */
function camera(): THREE.OrthographicCamera {
  const view = new THREE.OrthographicCamera(-2, 2, 1, -1, 0.1, 100);
  view.position.set(0, 0, 10);
  view.updateMatrixWorld(true);
  return view;
}

describe('widgetScreenRect', () => {
  it('measures every time outside a pass, and once per surface inside one', () => {
    const { element, measure } = surface();
    widgetScreenRect(element);
    widgetScreenRect(element);
    expect(measure).toHaveBeenCalledTimes(2);
    measure.mockClear();
    const result = widgetScreenPass(() => {
      widgetScreenRect(element);
      widgetScreenPass(() => widgetScreenRect(element));
      return widgetScreenRect(element).width;
    });
    expect(result).toBe(200);
    expect(measure).toHaveBeenCalledTimes(1);
    widgetScreenRect(element);
    expect(measure).toHaveBeenCalledTimes(2);
  });

  it('forgets what it measured when a pass throws', () => {
    const { element, measure } = surface();
    expect(() =>
      widgetScreenPass(() => {
        widgetScreenRect(element);
        throw new Error('stop');
      }),
    ).toThrow('stop');
    widgetScreenRect(element);
    expect(measure).toHaveBeenCalledTimes(2);
  });
});

describe('widgetScreenClipPolyline', () => {
  it('gives each step the segment a single clip gives, measuring the pane once', () => {
    const { element, measure } = surface();
    const pane = { camera: camera(), pickElement: element };
    const points = [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(1, 0, 0)];
    const steps = widgetScreenClipPolyline(points, pane);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(steps).toEqual([
      widgetScreenClip(points[0]!, points[1]!, pane),
      widgetScreenClip(points[1]!, points[2]!, pane),
    ]);
    expect(steps[0]).toEqual({ x0: 60, y0: 70, x1: 110, y1: 45 });
  });

  it('cuts steps at the edge of the view and drops steps wholly outside', () => {
    const { element } = surface();
    const pane = { camera: camera(), pickElement: element };
    const points = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(4, 0, 0), new THREE.Vector3(6, 0, 0)];
    const [inside, outside] = widgetScreenClipPolyline(points, pane);
    expect(inside).toEqual({ x0: 110, y0: 70, x1: 210, y1: 70 });
    expect(outside).toBeNull();
  });

  it('returns no steps for one point or none', () => {
    const { element } = surface();
    const pane = { camera: camera(), pickElement: element };
    expect(widgetScreenClipPolyline([new THREE.Vector3()], pane)).toEqual([]);
    expect(widgetScreenClipPolyline([], pane)).toEqual([]);
  });
});
