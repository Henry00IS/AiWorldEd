import type * as THREE from 'three';

/**
 * Draws the scene into the headset: XR rendering is switched on only for this
 * draw, so every other draw of the shared renderer (thumbnails, previews, the
 * viewport's overlays) keeps using its own camera and target, and the renderer
 * points back at the canvas afterwards.
 *
 * @param renderer Shared renderer presenting the session.
 * @param scene Scene.
 * @param camera Rig camera (the headset pose is applied by the renderer).
 * @param clearColor Background color.
 */
export function vrFrameRender(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  clearColor: number,
): void {
  renderer.setScissorTest(false);
  renderer.setClearColor(clearColor, 1);
  renderer.clear(true, true, true);
  renderer.xr.enabled = true;
  try {
    renderer.render(scene, camera);
  } finally {
    renderer.xr.enabled = false;
    renderer.setRenderTarget(null);
  }
}
