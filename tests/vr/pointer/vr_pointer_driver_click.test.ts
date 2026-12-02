import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  VR_POINTER_CLICK_SLOP_PIXELS,
  VrPointerDriver,
  vrPointerClickSlopPixels,
  type VrPointerSurface,
} from '@/vr/pointer/vr_pointer_driver.js';

/**
 * Builds a deferred viewport surface that records each event with the camera
 * direction at the moment the editor gets it.
 *
 * @returns Surface, event log and the deferred queue.
 */
function vrTestSurface() {
  const element = document.createElement('div');
  element.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0 }) as DOMRect;
  const camera = new THREE.PerspectiveCamera(70, 800 / 600, 0.05, 100);
  const queue: (() => void)[] = [];
  const seen: { type: string; x: number; y: number; forward: THREE.Vector3 }[] = [];
  const surface: VrPointerSurface = {
    element: () => element,
    shield: () => null,
    camera: () => camera,
    place: (position, quaternion) => {
      camera.position.copy(position);
      camera.quaternion.copy(quaternion);
      camera.updateMatrixWorld(true);
    },
    defer: (run) => queue.push(run),
  };
  for (const type of ['pointerdown', 'pointermove', 'pointerup'])
    element.addEventListener(type, (event) => {
      const { clientX: x, clientY: y } = event as PointerEvent;
      seen.push({ type, x, y, forward: camera.getWorldDirection(new THREE.Vector3()) });
    });
  const flush = (): void => queue.splice(0).forEach((run) => run());
  return { surface, seen, flush };
}

describe('VrPointerDriver clicks from a shaking hand', () => {
  it('releases a click with the camera of its press, even when the aim moved by then', () => {
    const { surface, seen, flush } = vrTestSurface();
    const driver = new VrPointerDriver(surface);
    const origin = new THREE.Vector3(0, 1, 0);
    const aim = new THREE.Vector3(0, 0, -1);
    const wobbled = new THREE.Vector3(Math.sin(0.025), 0, -Math.cos(0.025));
    driver.update(origin, aim, null, 3, 0);
    driver.update(origin, aim, 0, 3, 0.01);
    flush();
    driver.update(origin, wobbled, 0, 3, 0.02);
    driver.update(origin, wobbled, null, 3, 0.03);
    flush();
    const down = seen.find((event) => event.type === 'pointerdown');
    const up = seen.find((event) => event.type === 'pointerup');
    expect(seen.map((event) => event.type)).toEqual(['pointermove', 'pointerdown', 'pointerup']);
    expect(up?.x).toBe(down?.x);
    expect(up?.forward.z).toBeCloseTo(-1);
    expect(up?.forward.x).toBeCloseTo(0);
  });

  it('lets a press wobble about 2 degrees before it turns into a drag', () => {
    expect(vrPointerClickSlopPixels(600, 70)).toBeCloseTo(
      (300 / Math.tan((35 * Math.PI) / 180)) * Math.tan(Math.PI / 90),
    );
    expect(vrPointerClickSlopPixels(10, 70)).toBe(VR_POINTER_CLICK_SLOP_PIXELS);
  });

  it('clicks once where the laser points and runs the follow-up after the click reached the editor', () => {
    const { surface, seen, flush } = vrTestSurface();
    const driver = new VrPointerDriver(surface);
    const order: string[] = [];
    const isClicked = driver.click(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), 2, 0, () =>
      order.push(`after ${seen.length}`),
    );
    expect(isClicked).toBe(true);
    flush();
    expect(seen.map((event) => event.type)).toEqual(['pointermove', 'pointerdown', 'pointerup']);
    expect(order).toEqual(['after 3']);
    expect(driver.getIsPressed()).toBe(false);
  });
});
