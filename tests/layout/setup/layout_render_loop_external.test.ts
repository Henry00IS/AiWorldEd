import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { LayoutRenderLoop } from '@/layout/setup/layout_render_loop.js';
import type { ViewportEditor } from '@/viewports/core/viewport_editor.js';
import type { CoordinatorCameraFit } from '@/navigation/camera/coordinator_camera_fit.js';
import type { MultiViewComposer } from '@/viewports/core/multi_view_composer.js';
import type { SharedWorldScene } from '@/viewports/shared/shared_world_scene.js';

/**
 * Builds a viewport stand-in.
 *
 * @returns Viewport.
 */
function viewportFake(): ViewportEditor {
  const container = document.createElement('div');
  const content = document.createElement('div');
  container.appendChild(content);
  return {
    render: vi.fn(),
    prepareRender: vi.fn(),
    endRenderPass: vi.fn(),
    update: vi.fn(),
    resize: vi.fn(),
    getCamera: () => new THREE.PerspectiveCamera(),
    getContentElement: () => content,
    getContainer: () => container,
  } as unknown as ViewportEditor;
}

/**
 * Waits for one browser animation frame.
 *
 * @returns Resolves after the frame.
 */
function frameWait(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

describe('LayoutRenderLoop external driver', () => {
  let loop: LayoutRenderLoop;

  afterEach(() => loop?.dispose());

  it('stops browser frames and renders through the outside clock', async () => {
    loop = new LayoutRenderLoop();
    const viewport = viewportFake();
    const composerRender = vi.fn();
    const beforeRender = vi.fn();
    loop.bind({
      getActiveViewports: () => [viewport],
      cameraFitCoordinator: { updateAnimations: vi.fn() } as unknown as CoordinatorCameraFit,
      clipPlaneHandler: null,
      onBeforeRender: beforeRender,
      multiViewComposer: { render: composerRender } as unknown as MultiViewComposer,
      sharedScene: { getScene: () => new THREE.Scene() } as unknown as SharedWorldScene,
    });
    loop.start();
    await frameWait();
    loop.externalDriverBegin();
    composerRender.mockClear();
    beforeRender.mockClear();
    await frameWait();
    await frameWait();
    expect(composerRender).not.toHaveBeenCalled();
    expect(loop.getIsExternallyDriven()).toBe(true);
    const render = vi.fn();
    loop.externalFrameStep({ viewport: () => viewport, render });
    expect(render).toHaveBeenCalledTimes(1);
    expect(beforeRender).toHaveBeenCalledTimes(1);
    expect(composerRender).not.toHaveBeenCalled();
    loop.externalDriverEnd();
    await frameWait();
    await frameWait();
    expect(composerRender).toHaveBeenCalled();
  });

  it('ignores outside frames while not externally driven', () => {
    loop = new LayoutRenderLoop();
    const render = vi.fn();
    loop.externalFrameStep({ viewport: () => null, render });
    expect(render).not.toHaveBeenCalled();
  });

  it('keeps after-render work for the next desktop frame while externally driven', async () => {
    loop = new LayoutRenderLoop();
    const viewport = viewportFake();
    loop.bind({
      getActiveViewports: () => [viewport],
      cameraFitCoordinator: { updateAnimations: vi.fn() } as unknown as CoordinatorCameraFit,
      clipPlaneHandler: null,
      onBeforeRender: vi.fn(),
      multiViewComposer: { render: vi.fn() } as unknown as MultiViewComposer,
      sharedScene: { getScene: () => new THREE.Scene() } as unknown as SharedWorldScene,
    });
    loop.externalDriverBegin();
    const grab = vi.fn();
    loop.afterRenderOnce(grab);
    loop.externalFrameStep({ viewport: () => viewport, render: vi.fn() });
    expect(grab).not.toHaveBeenCalled();
    loop.externalDriverEnd();
    await frameWait();
    await frameWait();
    expect(grab).toHaveBeenCalledTimes(1);
  });
});
