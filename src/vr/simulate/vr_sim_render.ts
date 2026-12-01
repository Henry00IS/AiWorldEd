import type * as THREE from 'three';

/**
 * Draws the simulated headset view into the perspective viewport's rectangle of
 * the shared canvas, inside the editor's viewport pass like the headset draw
 * (the pass shows the grid, headlight and tool widgets only while it runs).
 *
 * @param renderer Shared renderer.
 * @param scene Scene.
 * @param camera Simulated head camera.
 * @param element Viewport element the picture covers.
 * @param clearColor Background color.
 */
export function vrSimRender(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  element: HTMLElement,
  clearColor: number,
): void {
  const rect = element.getBoundingClientRect();
  const canvas = renderer.domElement.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const x = rect.left - canvas.left;
  const y = canvas.bottom - rect.bottom;
  const aspect = rect.width / rect.height;
  if (Math.abs(camera.aspect - aspect) > 1e-4) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  renderer.setRenderTarget(null);
  renderer.setViewport(x, y, rect.width, rect.height);
  renderer.setScissor(x, y, rect.width, rect.height);
  renderer.setScissorTest(true);
  renderer.setClearColor(clearColor, 1);
  renderer.clear(true, true, true);
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
}
