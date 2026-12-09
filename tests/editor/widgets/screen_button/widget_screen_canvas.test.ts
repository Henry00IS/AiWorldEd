import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  WidgetScreenCanvas,
  widgetScreenCanvasShapes,
  type WidgetScreenDotLook,
  type WidgetScreenLineLook,
} from '@/editor/widgets/screen_button/widget_screen_canvas.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';

/** Pane rectangle: x from -2 to 2 maps to 0 to 200, y from 1 to -1 to 0 to 100. */
const RECT = { left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, x: 0, y: 0 } as DOMRect;

/** Look of a dot. */
const DOT: WidgetScreenDotLook = {
  size: 10,
  radius: 5,
  diamond: false,
  edge: 'var(--test-edge, #ff0000)',
  fill: '',
  tag: { role: 'point', index: 0, selected: false },
};

/** Look of a line. */
const LINE: WidgetScreenLineLook = { width: 2, color: '#00ff00', tag: { role: 'line', index: 0, selected: false } };

/**
 * Builds a pane looking down Z at the origin, and a fake 2D context that
 * records the calls painting makes.
 *
 * @returns Pane and context spies.
 */
function setup() {
  const pick = document.createElement('div');
  document.body.append(pick);
  vi.spyOn(pick, 'getBoundingClientRect').mockReturnValue(RECT);
  const camera = new THREE.OrthographicCamera(-2, 2, 1, -1, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.updateMatrixWorld();
  const names = ['setTransform', 'clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill', 'roundRect'];
  const context: Record<string, unknown> = Object.fromEntries(names.map((name) => [name, vi.fn()]));
  Object.assign(context, { save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn() });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  const pane: EditorViewportPickContext = { camera, pickElement: pick };
  return { pane, context: context as Record<string, ReturnType<typeof vi.fn>> };
}

/**
 * Returns the layer's only canvas.
 *
 * @param layer Layer.
 * @returns Canvas.
 */
function canvasOf(layer: WidgetScreenCanvas): HTMLCanvasElement {
  const [canvas] = layer.canvases();
  if (!canvas) throw new Error('no canvas');
  return canvas;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('WidgetScreenCanvas', () => {
  it('lays one canvas over the pane and keeps the shapes of the frame', () => {
    const { pane } = setup();
    const layer = new WidgetScreenCanvas('5', 'test');
    layer.begin();
    expect(layer.dot(pane, new THREE.Vector3(0, 0, 0), DOT)).toBe(true);
    layer.line(pane, new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0), LINE);
    layer.end();
    const canvas = canvasOf(layer);
    expect([canvas.style.left, canvas.style.top, canvas.style.width, canvas.style.height]).toEqual([
      '0px',
      '0px',
      '200px',
      '100px',
    ]);
    expect([canvas.style.zIndex, canvas.style.pointerEvents, canvas.dataset['screenCanvas']]).toEqual([
      '5',
      'none',
      'test',
    ]);
    expect(widgetScreenCanvasShapes(canvas).map((shape) => shape.kind)).toEqual(['dot', 'line']);
    expect(widgetScreenCanvasShapes(canvas)[0]).toMatchObject({ x: 100, y: 50 });
    expect(widgetScreenCanvasShapes(canvas)[1]).toMatchObject({ x0: 50, y0: 50, x1: 150, y1: 50 });
  });

  it('leaves out dots out of view and keeps only the part of a line in view', () => {
    const { pane } = setup();
    const layer = new WidgetScreenCanvas('5', 'test');
    layer.begin();
    expect(layer.dot(pane, new THREE.Vector3(5, 0, 0), DOT)).toBe(false);
    layer.line(pane, new THREE.Vector3(0, 0, 0), new THREE.Vector3(8, 0, 0), LINE);
    layer.line(pane, new THREE.Vector3(5, 5, 0), new THREE.Vector3(8, 5, 0), LINE);
    layer.end();
    const shapes = widgetScreenCanvasShapes(canvasOf(layer));
    expect(shapes).toHaveLength(1);
    expect(shapes[0]).toMatchObject({ kind: 'line', x0: 100, x1: 200 });
  });

  it('paints only when the shapes change, and hides the canvas of an empty frame', () => {
    const { pane, context } = setup();
    const layer = new WidgetScreenCanvas('4', 'test');
    const frame = (x: number) => {
      layer.begin();
      layer.dot(pane, new THREE.Vector3(x, 0, 0), DOT);
      layer.end();
    };
    frame(0);
    frame(0);
    expect(context['clearRect']).toHaveBeenCalledTimes(1);
    frame(1);
    expect(context['clearRect']).toHaveBeenCalledTimes(2);
    layer.begin();
    layer.end();
    expect(canvasOf(layer).hidden).toBe(true);
    expect(widgetScreenCanvasShapes(canvasOf(layer))).toEqual([]);
    frame(1);
    expect(canvasOf(layer).hidden).toBe(false);
  });

  it('paints dots and lines in the order given, resolving theme colours and their fallbacks', () => {
    const { pane, context } = setup();
    const layer = new WidgetScreenCanvas('4', 'test');
    const strokes: string[] = [];
    context['stroke']!.mockImplementation(function (this: { strokeStyle: string }) {
      strokes.push(this.strokeStyle);
    });
    layer.begin();
    layer.line(pane, new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0), LINE);
    layer.dot(pane, new THREE.Vector3(0, 0, 0), { ...DOT, fill: '#0000ff', diamond: true });
    layer.end();
    expect(strokes).toEqual(['#00ff00', '#ff0000']);
    expect(context['fill']).toHaveBeenCalledTimes(1);
    expect(context['rotate']).toHaveBeenCalledWith(Math.PI / 4);
  });

  it('draws nothing and throws nothing where no 2D context is to be had', () => {
    const { pane } = setup();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const layer = new WidgetScreenCanvas('4', 'test');
    layer.begin();
    layer.dot(pane, new THREE.Vector3(0, 0, 0), DOT);
    expect(() => layer.end()).not.toThrow();
    expect(widgetScreenCanvasShapes(canvasOf(layer))).toHaveLength(1);
  });

  it('removes its canvases when disposed', () => {
    const { pane } = setup();
    const layer = new WidgetScreenCanvas('4', 'test');
    layer.begin();
    layer.dot(pane, new THREE.Vector3(0, 0, 0), DOT);
    layer.end();
    layer.dispose();
    expect(document.querySelector('canvas')).toBeNull();
    expect(layer.canvases()).toEqual([]);
  });
});
