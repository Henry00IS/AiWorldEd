import { describe, expect, it, vi } from 'vitest';
import { sharedSurfaceCanvasBoundsFromPanes } from '@/viewports/shared/shared_surface_canvas_bounds.js';

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  /** Renderer stand-in that records buffer sizes. */
  class FakeRenderer {
    static sizes: [number, number][] = [];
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
      FakeRenderer.sizes.push([width, height]);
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
  const values = { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height };
  Object.entries(values).forEach(([key, value]) => Object.defineProperty(element, key, { value, configurable: true }));
  return element;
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
  Object.defineProperty(element, 'clientWidth', { value: width, configurable: true });
  Object.defineProperty(element, 'clientHeight', { value: height, configurable: true });
  return element;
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

describe('sharedSurfaceCanvasBoundsFromPanes', () => {
  it('covers the whole host when the 3D panes fill it', () => {
    const bounds = sharedSurfaceCanvasBoundsFromPanes(
      host(800, 600),
      panes([boxElement(0, 0, 400, 600), boxElement(400, 0, 400, 600)]),
    );
    expect(bounds()).toBeNull();
  });

  it('shrinks to the 3D panes when panels cover the right edge', () => {
    const bounds = sharedSurfaceCanvasBoundsFromPanes(
      host(1000, 600),
      panes([boxElement(0, 0, 390, 600), boxElement(392, 0, 388, 600)]),
    );
    expect(bounds()).toEqual({ left: 0, top: 0, width: 780, height: 600 });
  });

  it('shrinks from the left and top edges too', () => {
    const bounds = sharedSurfaceCanvasBoundsFromPanes(host(1000, 600), panes([boxElement(220, 100, 780, 500)]));
    expect(bounds()).toEqual({ left: 220, top: 100, width: 780, height: 500 });
  });

  it('keeps a panel between two 3D panes inside the canvas', () => {
    const bounds = sharedSurfaceCanvasBoundsFromPanes(
      host(900, 600),
      panes([boxElement(0, 0, 300, 600), boxElement(600, 0, 300, 600)]),
    );
    expect(bounds()).toBeNull();
  });

  it('ignores hidden 3D panes, as while a panel is maximized', () => {
    const bounds = sharedSurfaceCanvasBoundsFromPanes(
      host(900, 600),
      panes([boxElement(0, 0, 0, 0), boxElement(0, 0, 450, 0)]),
    );
    expect(bounds()).toBeNull();
  });

  it('follows the panes while one is maximized', () => {
    const bounds = sharedSurfaceCanvasBoundsFromPanes(
      host(900, 600),
      panes([boxElement(0, 0, 0, 0), boxElement(0, 0, 700, 600)]),
    );
    expect(bounds()).toEqual({ left: 0, top: 0, width: 700, height: 600 });
  });

  it('covers the host when there are no 3D panes at all', () => {
    expect(sharedSurfaceCanvasBoundsFromPanes(host(900, 600), panes([]))()).toBeNull();
  });

  it('measures again on every call', () => {
    const pane = boxElement(0, 0, 500, 600);
    const bounds = sharedSurfaceCanvasBoundsFromPanes(host(900, 600), panes([pane]));
    expect(bounds()?.width).toBe(500);
    Object.defineProperty(pane, 'offsetWidth', { value: 900, configurable: true });
    expect(bounds()).toBeNull();
  });
});

describe('SharedWebGLSurface canvas bounds', () => {
  it('fills the host with no bounds', () => {
    const surface = new SharedWebGLSurface(host(800, 600));
    surface.resize(800, 600);
    const style = surface.getCanvas().style;
    expect([style.left, style.top, style.width, style.height]).toEqual(['0px', '0px', '100%', '100%']);
    expect(surface.getLogicalSize()).toEqual({ width: 800, height: 600 });
    surface.dispose();
  });

  it('sizes the buffer and places the canvas on the bounds box', () => {
    const surface = new SharedWebGLSurface(host(1000, 600));
    surface.setCanvasBounds(() => ({ left: 10, top: 20, width: 700, height: 500 }));
    surface.resize(1000, 600);
    const style = surface.getCanvas().style;
    expect([style.left, style.top, style.width, style.height]).toEqual(['10px', '20px', '700px', '500px']);
    expect(surface.getLogicalSize()).toEqual({ width: 700, height: 500 });
    surface.dispose();
  });

  it('goes back to filling the host when the bounds give no box', () => {
    const surface = new SharedWebGLSurface(host(1000, 600));
    let box: { left: number; top: number; width: number; height: number } | null = {
      left: 0,
      top: 0,
      width: 700,
      height: 600,
    };
    surface.setCanvasBounds(() => box);
    surface.resize(1000, 600);
    box = null;
    surface.resize(1000, 600);
    expect(surface.getCanvas().style.width).toBe('100%');
    expect(surface.getLogicalSize()).toEqual({ width: 1000, height: 600 });
    surface.dispose();
  });

  it('skips measuring on frames where the host keeps its size', () => {
    const workspace = host(1000, 600);
    const surface = new SharedWebGLSurface(workspace);
    const bounds = vi.fn(() => ({ left: 0, top: 0, width: 700, height: 600 }));
    surface.setCanvasBounds(bounds);
    surface.resize(1000, 600);
    bounds.mockClear();
    surface.syncSizeFromWorkspace();
    surface.syncSizeFromWorkspace();
    expect(bounds).not.toHaveBeenCalled();
    Object.defineProperty(workspace, 'clientWidth', { value: 1200, configurable: true });
    surface.syncSizeFromWorkspace();
    expect(bounds).toHaveBeenCalledOnce();
    surface.dispose();
  });

  it('keeps the buffer at least one pixel for an empty box', () => {
    const surface = new SharedWebGLSurface(host(1000, 600));
    surface.setCanvasBounds(() => ({ left: 0, top: 0, width: 0, height: 0 }));
    surface.resize(1000, 600);
    expect(surface.getLogicalSize()).toEqual({ width: 1, height: 1 });
    expect(surface.getCanvas().style.width).toBe('1px');
    surface.dispose();
  });

  it('does not touch the canvas style again while the box stays the same', () => {
    const surface = new SharedWebGLSurface(host(1000, 600));
    surface.setCanvasBounds(() => ({ left: 0, top: 0, width: 700, height: 600 }));
    surface.resize(1000, 600);
    surface.getCanvas().style.width = '5px';
    surface.resize(1000, 600);
    expect(surface.getCanvas().style.width).toBe('5px');
    surface.dispose();
  });
});
