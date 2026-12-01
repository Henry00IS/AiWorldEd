import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VrPointerDriver, type VrPointerSurface } from '@/vr/pointer/vr_pointer_driver.js';
import { VR_POINTER_NO_MODIFIERS } from '@/vr/pointer/vr_pointer_events.js';

describe('VrPointerDriver deferred dispatch', () => {
  it('queues events for after the headset frame, in order, with the modifiers held at the time', () => {
    const element = document.createElement('div');
    element.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, x: 0, y: 0 }) as DOMRect;
    const camera = new THREE.PerspectiveCamera(70, 2, 0.05, 100);
    const queue: (() => void)[] = [];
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
    const seen: string[] = [];
    for (const type of ['pointermove', 'pointerdown', 'pointerup'])
      element.addEventListener(type, (event) =>
        seen.push(`${type}${(event as PointerEvent).shiftKey ? '+shift' : ''}`),
      );
    const driver = new VrPointerDriver(surface);
    const modifiers = { ...VR_POINTER_NO_MODIFIERS, shiftKey: true };
    const origin = new THREE.Vector3(0, 1, 0);
    const direction = new THREE.Vector3(0, 0, -1);
    driver.update(origin, direction, null, 2, 0, modifiers);
    driver.update(origin, direction, 0, 2, 0.01, modifiers);
    modifiers.shiftKey = false;
    driver.update(origin, direction, null, 2, 0.02, modifiers);
    expect(seen).toEqual([]);
    queue.forEach((run) => run());
    expect(seen).toEqual(['pointermove+shift', 'pointerdown+shift', 'pointerup', 'pointermove']);
  });
});
