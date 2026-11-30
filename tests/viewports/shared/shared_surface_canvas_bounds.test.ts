import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { sharedSurfaceCanvasBoundsFromPanes } from '@/viewports/shared/shared_surface_canvas_bounds.js';
import type { PaneCssRect } from '@/viewports/pane/pane_content_rect.js';
import { areaPixelInsetsUniform } from '@/layout/area/area_pixel_rect.js';

const NO_GUTTER = areaPixelInsetsUniform(0);
const GUTTER = areaPixelInsetsUniform(4);

const rendererCalls: string[] = [];

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  /** Renderer stand-in that records the calls the surface makes. */
  class FakeRenderer {
    autoClear = true;
    outputColorSpace = '';
    /** Accepts the pixel ratio. */
    setPixelRatio(): void {}
    /** Accepts the scissor flag. */
    setScissorTest(): void {}
    /**
     * Records a buffer size.
     *
     * @param width Width.
     * @param height Height.
     */
    setSize(width: number, height: number): void {
      rendererCalls.push(`setSize ${width}x${height}`);
    }
    /** Accepts a viewport. */
    setViewport(): void {}
    /** Accepts a scissor box. */
    setScissor(): void {}
    /** Accepts a clear colour. */
    setClearColor(): void {}
    /** Records a clear. */
    clear(): void {
      rendererCalls.push('clear');
    }
    /** Records a draw. */
    render(): void {
      rendererCalls.push('render');
    }
    /** Accepts disposal. */
    dispose(): void {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});

const { SharedWebGLSurface } = await import('@/viewports/shared/shared_webgl_surface.js');

/**
 * Builds an element with a fixed layout box.
 *
 * @param left Offset left.
 * @param top Offset top.
 * @param width Width.
 * @param height Height.
 * @returns Element.
 */
function boxElement(left: number, top: number, width: number, height: number): HTMLElement {
  const element = document.createElement('div');
  boxSet(element, left, top, width, height);
  return element;
}

/**
 * Overrides an element's layout box.
 *
 * @param element Element.
 * @param left Offset left.
 * @param top Offset top.
 * @param width Width.
 * @param height Height.
 */
function boxSet(element: HTMLElement, left: number, top: number, width: number, height: number): void {
  const values = { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height };
  Object.entries(values).forEach(([key, value]) => Object.defineProperty(element, key, { value, configurable: true }));
}

/**
 * Builds a workspace host with a client size.
 *
 * @param width Width.
 * @param height Height.
 * @returns Host.
 */
function host(width: number, height: number): HTMLElement {
  const element = document.createElement('div');
  hostSizeSet(element, width, height);
  return element;
}

/**
 * Changes a host's client size.
 *
 * @param element Host.
 * @param width Width.
 * @param height Height.
 */
function hostSizeSet(element: HTMLElement, width: number, height: number): void {
  Object.defineProperty(element, 'clientWidth', { value: width, configurable: true });
  Object.defineProperty(element, 'clientHeight', { value: height, configurable: true });
}

/**
 * Wraps containers as a pane source.
 *
 * @param containers Pane containers.
 * @returns Pane source.
 */
function panes(containers: HTMLElement[]): { getPanes: () => { getContainer: () => HTMLElement }[] } {
  return { getPanes: () => containers.map((container) => ({ getContainer: () => container })) };
}

/**
 * Builds a bounds source whose layout revision changes on every call.
 *
 * @param workspace Host.
 * @param containers Pane containers.
 * @returns Bounds source.
 */
function freshBounds(workspace: HTMLElement, containers: HTMLElement[], gutter = NO_GUTTER): () => PaneCssRect | null {
  let revision = 0;
  return sharedSurfaceCanvasBoundsFromPanes(workspace, panes(containers), () => revision++, gutter);
}

describe('sharedSurfaceCanvasBoundsFromPanes', () => {
  it('covers the whole host when the 3D panes fill it', () => {
    expect(freshBounds(host(800, 600), [boxElement(0, 0, 400, 600), boxElement(400, 0, 400, 600)])()).toBeNull();
  });

  it('shrinks to the 3D panes when panels cover the right edge', () => {
    const bounds = freshBounds(host(1000, 600), [boxElement(0, 0, 390, 600), boxElement(392, 0, 388, 600)]);
    expect(bounds()).toEqual({ left: 0, top: 0, width: 780, height: 600 });
  });

  it('shrinks from the left and top edges too', () => {
    const bounds = freshBounds(host(1000, 600), [boxElement(220, 100, 780, 500)]);
    expect(bounds()).toEqual({ left: 220, top: 100, width: 780, height: 500 });
  });

  it('keeps a panel between two 3D panes inside the canvas', () => {
    expect(freshBounds(host(900, 600), [boxElement(0, 0, 300, 600), boxElement(600, 0, 300, 600)])()).toBeNull();
  });

  it('ignores hidden 3D panes and covers the host when none is visible', () => {
    expect(freshBounds(host(900, 600), [boxElement(0, 0, 0, 0), boxElement(0, 0, 450, 0)])()).toBeNull();
    expect(freshBounds(host(900, 600), [])()).toBeNull();
  });

  it('follows the panes while one is maximized', () => {
    const bounds = freshBounds(host(900, 600), [boxElement(0, 0, 0, 0), boxElement(0, 0, 700, 600)]);
    expect(bounds()).toEqual({ left: 0, top: 0, width: 700, height: 600 });
  });

  it('does not measure the panes again while the layout and host stay the same', () => {
    const pane = boxElement(0, 0, 500, 600);
    const source = panes([pane]);
    const getPanes = vi.spyOn(source, 'getPanes');
    const bounds = sharedSurfaceCanvasBoundsFromPanes(host(900, 600), source, () => 7, NO_GUTTER);
    expect(bounds()?.width).toBe(500);
    boxSet(pane, 0, 0, 900, 600);
    expect(bounds()?.width).toBe(500);
    expect(getPanes).toHaveBeenCalledOnce();
  });

  it('measures again when the layout revision changes', () => {
    const pane = boxElement(0, 0, 500, 600);
    let revision = 1;
    const bounds = sharedSurfaceCanvasBoundsFromPanes(host(900, 600), panes([pane]), () => revision, NO_GUTTER);
    expect(bounds()?.width).toBe(500);
    boxSet(pane, 0, 0, 640, 600);
    revision = 2;
    expect(bounds()?.width).toBe(640);
  });

  it('measures again when the host changes size', () => {
    const workspace = host(900, 600);
    const bounds = sharedSurfaceCanvasBoundsFromPanes(
      workspace,
      panes([boxElement(0, 0, 900, 600)]),
      () => 1,
      NO_GUTTER,
    );
    expect(bounds()).toBeNull();
    hostSizeSet(workspace, 1200, 600);
    expect(bounds()).toEqual({ left: 0, top: 0, width: 900, height: 600 });
  });
});

describe('sharedSurfaceCanvasBoundsFromPanes with separators', () => {
  /**
   * Builds the four 3D panes of a quad that ends where the Outliner starts.
   *
   * @returns Quad containers at their pixel boxes.
   */
  function quadBeforePanels(): HTMLElement[] {
    return [
      boxElement(2, 2, 586, 401),
      boxElement(592, 2, 586, 401),
      boxElement(2, 407, 586, 400),
      boxElement(592, 407, 586, 400),
    ];
  }

  it('covers the 3D views and their separators, exactly the box they fill without panels', () => {
    expect(freshBounds(host(1600, 809), quadBeforePanels(), GUTTER)()).toEqual({
      left: 0,
      top: 0,
      width: 1180,
      height: 809,
    });
  });

  it('lands on whole pixels', () => {
    const box = freshBounds(host(1600, 809), quadBeforePanels(), GUTTER)()!;
    Object.values(box).forEach((value) => expect(Number.isInteger(value)).toBe(true));
  });

  it('covers the whole host when the 3D views and separators fill it', () => {
    const containers = [boxElement(2, 2, 586, 805), boxElement(592, 2, 586, 805)];
    expect(freshBounds(host(1180, 809), containers, GUTTER)()).toBeNull();
  });

  it('stays inside the host when a pane touches its edge', () => {
    expect(freshBounds(host(1000, 600), [boxElement(0, 0, 500, 600)], GUTTER)()).toEqual({
      left: 0,
      top: 0,
      width: 502,
      height: 600,
    });
  });

  it('keeps the separators on the left when panels sit left of the views', () => {
    expect(freshBounds(host(1600, 809), [boxElement(422, 2, 1176, 805)], GUTTER)()).toEqual({
      left: 420,
      top: 0,
      width: 1180,
      height: 809,
    });
  });
});

describe('SharedWebGLSurface sizing', () => {
  beforeEach(() => {
    rendererCalls.length = 0;
  });

  it('fills the host with no bounds', () => {
    const surface = new SharedWebGLSurface(host(800, 600));
    const style = surface.getCanvas().style;
    expect([style.left, style.top, style.width, style.height]).toEqual(['0px', '0px', '100%', '100%']);
    expect(surface.getLogicalSize()).toEqual({ width: 800, height: 600 });
    surface.dispose();
  });

  it('places the canvas on the bounds box and sizes the buffer to it', () => {
    const surface = new SharedWebGLSurface(host(1000, 600));
    surface.setCanvasBounds(() => ({ left: 10, top: 20, width: 700, height: 500 }));
    surface.syncSizeFromWorkspace();
    const style = surface.getCanvas().style;
    expect([style.left, style.top, style.width, style.height]).toEqual(['10px', '20px', '700px', '500px']);
    expect(surface.getLogicalSize()).toEqual({ width: 700, height: 500 });
    surface.dispose();
  });

  it.each([
    [1599, 809, [2, 2, 586, 401], [592, 2, 585, 401]],
    [1366, 645, [2, 2, 469, 319], [475, 2, 469, 319]],
    [1281, 598, [2, 2, 426, 295], [432, 2, 427, 295]],
  ])('gives a %ix%i layout the canvas box and buffer the views had without panels', (width, height, a, b) => {
    const workspace = host(width, height);
    const surface = new SharedWebGLSurface(workspace);
    const containers = [a, b].map(([left, top, w]) => boxElement(left!, top!, w!, height - 4));
    surface.setCanvasBounds(freshBounds(workspace, containers, GUTTER));
    rendererCalls.length = 0;
    surface.syncSizeFromWorkspace();
    const style = surface.getCanvas().style;
    const viewsWidth = width - 420;
    expect([style.left, style.top, style.width, style.height]).toEqual([
      '0px',
      '0px',
      `${viewsWidth}px`,
      `${height}px`,
    ]);
    expect(rendererCalls).toEqual([`setSize ${viewsWidth}x${height}`]);
    surface.dispose();
  });

  it('sizes the buffer to exactly the CSS box of the canvas for odd boxes', () => {
    const surface = new SharedWebGLSurface(host(2000, 1200));
    let box = { left: 0, top: 0, width: 1, height: 1 };
    surface.setCanvasBounds(() => box);
    for (const [left, top, width, height] of [
      [0, 0, 1179, 809],
      [3, 1, 1001, 599],
      [420, 0, 1177, 1199],
    ]) {
      box = { left: left!, top: top!, width: width!, height: height! };
      surface.syncSizeFromWorkspace();
      const style = surface.getCanvas().style;
      expect([style.width, style.height]).toEqual([`${width}px`, `${height}px`]);
      expect(surface.getLogicalSize()).toEqual({ width, height });
    }
    surface.dispose();
  });

  it('never changes the drawing buffer from resize, which runs between renders', () => {
    const workspace = host(1000, 600);
    const surface = new SharedWebGLSurface(workspace);
    rendererCalls.length = 0;
    hostSizeSet(workspace, 1200, 700);
    surface.resize(1200, 700);
    expect(rendererCalls).toEqual([]);
    expect(surface.getLogicalSize()).toEqual({ width: 1000, height: 600 });
    surface.dispose();
  });

  it('resizes the buffer at the start of a render and draws in the same call', () => {
    const workspace = host(1000, 600);
    const surface = new SharedWebGLSurface(workspace);
    rendererCalls.length = 0;
    hostSizeSet(workspace, 1200, 700);
    surface.resize(1200, 700);
    const pane = { camera: new THREE.PerspectiveCamera(), viewportRect: { x: 0, y: 0, width: 100, height: 100 } };
    surface.renderPanes(new THREE.Scene(), [pane], 0);
    expect(rendererCalls).toEqual(['setSize 1200x700', 'clear', 'clear', 'render']);
    surface.dispose();
  });

  it('does not resize the buffer when the size did not change', () => {
    const surface = new SharedWebGLSurface(host(1000, 600));
    let width = 700;
    surface.setCanvasBounds(() => ({ left: 0, top: 0, width, height: 600 }));
    surface.syncSizeFromWorkspace();
    rendererCalls.length = 0;
    surface.syncSizeFromWorkspace();
    surface.renderPanes(new THREE.Scene(), [], 0);
    expect(rendererCalls).toEqual(['clear']);
    width = 701;
    surface.syncSizeFromWorkspace();
    expect(rendererCalls).toEqual(['clear', 'setSize 701x600']);
    surface.dispose();
  });

  it('goes back to filling the host when the bounds give no box', () => {
    const surface = new SharedWebGLSurface(host(1000, 600));
    let box: PaneCssRect | null = { left: 0, top: 0, width: 700, height: 600 };
    surface.setCanvasBounds(() => box);
    surface.syncSizeFromWorkspace();
    box = null;
    surface.syncSizeFromWorkspace();
    expect(surface.getCanvas().style.width).toBe('100%');
    expect(surface.getLogicalSize()).toEqual({ width: 1000, height: 600 });
    surface.dispose();
  });

  it('keeps the buffer at least one pixel for an empty box', () => {
    const surface = new SharedWebGLSurface(host(1000, 600));
    surface.setCanvasBounds(() => ({ left: 0, top: 0, width: 0, height: 0 }));
    surface.syncSizeFromWorkspace();
    expect(surface.getLogicalSize()).toEqual({ width: 1, height: 1 });
    expect(surface.getCanvas().style.width).toBe('1px');
    surface.dispose();
  });

  it('does not touch the canvas style again while the box stays the same', () => {
    const surface = new SharedWebGLSurface(host(1000, 600));
    surface.setCanvasBounds(() => ({ left: 0, top: 0, width: 700, height: 600 }));
    surface.syncSizeFromWorkspace();
    surface.getCanvas().style.width = '5px';
    surface.syncSizeFromWorkspace();
    expect(surface.getCanvas().style.width).toBe('5px');
    surface.dispose();
  });
});
