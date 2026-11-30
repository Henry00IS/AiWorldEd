import * as THREE from 'three';
import { getActiveThemeViewportPalette, type ThemeViewportPalette } from '@/viewports/theme/theme_viewport_palette.js';
import { ViewportBackgroundGradient } from '@/viewports/theme/viewport_background_gradient.js';
import { createEditorWebGLCanvas, getEditorWebGLRendererOptions } from '@/viewports/webgl/webgl_renderer_options.js';
import { markWebGLContextLossAsIntentional } from '@/viewports/webgl/webgl_context_diagnostics.js';
import { isDrawableRect } from '@/viewports/pane/pane_content_rect.js';
import type { RenderSurface, SurfaceRenderPane } from './render_surface.js';
import type { PaneCssRect } from '@/viewports/pane/pane_content_rect.js';
import type { SharedSurfaceCanvasBounds } from '@/viewports/shared/shared_surface_canvas_bounds.js';
import { imageManagerRendererAdd } from '@/texture/image_manager/image_manager_renderers.js';

/**
 * Positions a workspace canvas to fill the host box exactly (no independent
 * pixel width that can drift 1px from the pane grid).
 *
 * @param canvas Shared workspace canvas element.
 */
export function applySharedWorkspaceCanvasLayout(canvas: HTMLCanvasElement): void {
  canvas.style.position = 'absolute';
  canvas.style.left = '0';
  canvas.style.top = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.zIndex = '0';
  canvas.style.pointerEvents = 'none';
}

/** Optional construction overrides for shared workspace surfaces. */
export interface SharedWebGLSurfaceOptions {
  /**
   * Diagnostic owner name for context-loss logs. Defaults to shared_workspace.
   * Detached popups should use a distinct name such as detached_viewport.
   */
  ownerName?: string;
}

/**
 * Single-canvas WebGL surface for the main editor workspace. All in-window
 * panes scissor-render through this surface. Also used for detached popups with
 * a distinct owner name.
 */
export class SharedWebGLSurface implements RenderSurface {
  private readonly workspaceElement: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly logicalSize: THREE.Vector2;
  private isDisposed: boolean;
  private backgroundGradient: ViewportBackgroundGradient | null;
  /**
   * Removes the renderer from the image manager's list (Debug Menu, VRAM
   * estimates).
   */
  private readonly rendererUnlist: () => void;
  /** Box the canvas covers inside the host, or null for the whole host. */
  private canvasBounds: SharedSurfaceCanvasBounds | null = null;
  /** Host size given to the last resize, so unchanged frames skip all work. */
  private readonly hostSize = new THREE.Vector2(0, 0);
  /** Box last written to the canvas style, or null while it fills the host. */
  private readonly canvasStyleBox: PaneCssRect = { left: 0, top: 0, width: 0, height: 0 };
  /** Whether the canvas style currently fills the host, or is unset (null). */
  private canvasStyleFills: boolean | null = null;

  /**
   * Creates a surface and appends its canvas behind chrome in the workspace.
   *
   * @param workspaceElement Non-grid host that fills the viewport region.
   * @param options Optional owner name for diagnostics.
   */
  constructor(workspaceElement: HTMLElement, options: SharedWebGLSurfaceOptions = {}) {
    this.isDisposed = false;
    this.backgroundGradient = null;
    this.workspaceElement = workspaceElement;
    this.logicalSize = new THREE.Vector2(1, 1);
    const ownerName = options.ownerName ?? 'shared_workspace';
    this.canvas = createEditorWebGLCanvas(ownerName, workspaceElement.ownerDocument);
    applySharedWorkspaceCanvasLayout(this.canvas);
    workspaceElement.style.position = workspaceElement.style.position || 'relative';
    workspaceElement.insertBefore(this.canvas, workspaceElement.firstChild);
    this.renderer = new THREE.WebGLRenderer({
      ...getEditorWebGLRendererOptions({ alpha: false, antialias: true }),
      canvas: this.canvas,
    });
    const ownerWindow = workspaceElement.ownerDocument.defaultView ?? window;
    this.renderer.setPixelRatio(Math.min(ownerWindow.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setScissorTest(true);
    this.renderer.autoClear = false;
    this.rendererUnlist = imageManagerRendererAdd(ownerName, this.renderer);
    this.syncSizeFromWorkspace();
  }

  /**
   * Returns the shared WebGL renderer.
   *
   * @returns Renderer instance.
   */
  getRenderer(): THREE.WebGLRenderer {
    return this.renderer;
  }

  /**
   * Returns the workspace canvas.
   *
   * @returns Canvas element.
   */
  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  /**
   * Returns the workspace host used for layout measurement.
   *
   * @returns Workspace HTML element.
   */
  getWorkspaceElement(): HTMLElement {
    return this.workspaceElement;
  }

  /**
   * Returns the last logical size used for setSize / setViewport.
   *
   * @returns Width and height in logical CSS pixels.
   */
  getLogicalSize(): { width: number; height: number } {
    return { width: this.logicalSize.x, height: this.logicalSize.y };
  }

  /**
   * Sets where the canvas sits inside the host. Panes measure themselves
   * against the canvas, so a smaller canvas needs no other change. The box is
   * measured again on every resize call, which the layout makes whenever its
   * geometry changes, and whenever the host changes size.
   *
   * @param bounds Box source, or null to always cover the whole host.
   */
  setCanvasBounds(bounds: SharedSurfaceCanvasBounds | null): void {
    this.canvasBounds = bounds;
  }

  /**
   * Resizes the drawing buffer to the workspace client size, or to the canvas
   * bounds when they give a smaller box. Without bounds the canvas CSS stays
   * 100% of the host so DOM panes and the buffer share the same box.
   *
   * @param cssWidth CSS width in pixels.
   * @param cssHeight CSS height in pixels.
   */
  resize(cssWidth: number, cssHeight: number): void {
    if (this.isDisposed) return;
    this.hostSize.set(cssWidth, cssHeight);
    const box = this.canvasBounds?.() ?? null;
    this.applyCanvasFillStyles(box);
    const width = Math.max(1, Math.floor(box ? box.width : cssWidth));
    const height = Math.max(1, Math.floor(box ? box.height : cssHeight));
    if (width === this.logicalSize.x && height === this.logicalSize.y) return;
    this.logicalSize.set(width, height);
    this.renderer.setSize(width, height, false);
  }

  /**
   * Syncs the drawing buffer from the workspace host client box. Does nothing
   * while the host keeps the size of the last resize.
   */
  syncSizeFromWorkspace(): void {
    if (this.isDisposed) return;
    const width = Math.max(1, this.workspaceElement.clientWidth);
    const height = Math.max(1, this.workspaceElement.clientHeight);
    if (width === this.hostSize.x && height === this.hostSize.y) return;
    this.resize(width, height);
  }

  /**
   * Clears the full canvas then scissor-renders each pane.
   *
   * @param scene Shared editor scene.
   * @param panes Active pane passes.
   * @param clearColor Hex clear color for the full canvas (separators).
   */
  renderPanes(scene: THREE.Scene, panes: readonly SurfaceRenderPane[], clearColor: number): void {
    if (this.isDisposed) return;
    this.syncSizeFromWorkspace();
    const logicalWidth = Math.max(1, this.logicalSize.x);
    const logicalHeight = Math.max(1, this.logicalSize.y);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, logicalWidth, logicalHeight);
    this.renderer.setClearColor(clearColor, 1);
    this.renderer.clear(true, true, true);
    this.renderer.setScissorTest(true);
    const viewportPalette = getActiveThemeViewportPalette();
    for (const pane of panes) {
      if (!isDrawableRect(pane.viewportRect)) continue;
      const { x, y, width, height } = pane.viewportRect;
      this.renderer.setViewport(x, y, width, height);
      this.renderer.setScissor(x, y, width, height);
      this.renderer.setClearColor(viewportPalette.viewportBackground, 1);
      this.renderer.clear(true, true, true);
      this.paneBackgroundGradientRender(viewportPalette);
      pane.prepare?.();
      this.renderer.render(scene, pane.camera);
      pane.finalize?.();
    }
  }

  /**
   * Draws the theme's soft background gradient into the current pane when the
   * theme defines one.
   *
   * @param viewportPalette Active viewport palette.
   */
  private paneBackgroundGradientRender(viewportPalette: ThemeViewportPalette): void {
    const topColor = viewportPalette.viewportGradientTop;
    const bottomColor = viewportPalette.viewportGradientBottom;
    if (topColor === null || bottomColor === null) {
      return;
    }
    this.backgroundGradient ??= new ViewportBackgroundGradient();
    this.backgroundGradient.render(this.renderer, topColor, bottomColor);
  }

  /** Disposes the renderer and removes the canvas. */
  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.rendererUnlist();
    this.backgroundGradient?.dispose();
    this.backgroundGradient = null;
    markWebGLContextLossAsIntentional(this.canvas);
    this.renderer.dispose();
    if (typeof this.renderer.forceContextLoss === 'function') {
      this.renderer.forceContextLoss();
    }
    if (this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
  }

  /**
   * Places the canvas on its box, or keeps it identical to the workspace host
   * when there is none. Skips the style writes when nothing moved.
   *
   * @param box Box inside the host, or null for the whole host.
   */
  private applyCanvasFillStyles(box: PaneCssRect | null): void {
    if (this.canvasStyleUnchanged(box)) return;
    const style = this.canvasStyleRemember(box);
    style.left = box ? `${box.left}px` : '0';
    style.top = box ? `${box.top}px` : '0';
    style.width = box ? `${Math.max(1, box.width)}px` : '100%';
    style.height = box ? `${Math.max(1, box.height)}px` : '100%';
  }

  /**
   * Tells whether the canvas style already matches a box.
   *
   * @param box Box inside the host, or null for the whole host.
   * @returns True when no style write is needed.
   */
  private canvasStyleUnchanged(box: PaneCssRect | null): boolean {
    if (this.canvasStyleFills === null) return false;
    if (!box) return this.canvasStyleFills;
    const last = this.canvasStyleBox;
    const same = last.left === box.left && last.top === box.top;
    return !this.canvasStyleFills && same && last.width === box.width && last.height === box.height;
  }

  /**
   * Remembers the box about to be written to the canvas style.
   *
   * @param box Box inside the host, or null for the whole host.
   * @returns The canvas style to write to.
   */
  private canvasStyleRemember(box: PaneCssRect | null): CSSStyleDeclaration {
    this.canvasStyleFills = box === null;
    if (box) Object.assign(this.canvasStyleBox, box);
    return this.canvas.style;
  }
}
