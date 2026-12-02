import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { vrPointerProject, vrPointerRectCenter } from '@/vr/pointer/vr_pointer_projector.js';
import {
  vrPointerSmoothBlend,
  vrPointerSmoothBlendTimed,
  VrPointerSmoothing,
} from '@/vr/pointer/vr_pointer_smoothing.js';

describe('vrPointerProject', () => {
  it('maps the camera axis to the rectangle center and rejects points behind', () => {
    const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 100);
    camera.updateMatrixWorld(true);
    const rect = { left: 10, top: 20, width: 400, height: 200 };
    const point = { x: 0, y: 0 };
    const scratch = new THREE.Vector3();
    expect(vrPointerProject(camera, rect, new THREE.Vector3(0, 0, -5), scratch, point)).toBe(true);
    expect(point).toEqual(vrPointerRectCenter(rect, { x: 0, y: 0 }));
    expect(vrPointerProject(camera, rect, new THREE.Vector3(1, 1, -5), scratch, point)).toBe(true);
    expect(point.x).toBeGreaterThan(210);
    expect(point.y).toBeLessThan(120);
    expect(vrPointerProject(camera, rect, new THREE.Vector3(0, 0, 5), scratch, point)).toBe(false);
  });
});

describe('VrPointerSmoothing', () => {
  it('filters tremor and follows fast turns at once', () => {
    expect(vrPointerSmoothBlend(0, 1)).toBeCloseTo(0.2);
    expect(vrPointerSmoothBlend(2, 1)).toBe(1);
    const smoothing = new VrPointerSmoothing();
    smoothing.update(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
    smoothing.update(new THREE.Vector3(), new THREE.Vector3(0.001, 0, -1).normalize());
    expect(smoothing.direction.x).toBeLessThan(0.0005);
    smoothing.update(new THREE.Vector3(), new THREE.Vector3(1, 0, 0));
    expect(smoothing.direction.x).toBeCloseTo(1);
  });

  it('feels the same at any frame rate', () => {
    expect(vrPointerSmoothBlendTimed(0.01, 0.035, 1 / 90)).toBeCloseTo(vrPointerSmoothBlend(0.01, 0.035));
    const twoSmall = 1 - (1 - vrPointerSmoothBlendTimed(0.005, 0.035, 1 / 180)) ** 2;
    expect(vrPointerSmoothBlendTimed(0.01, 0.035, 1 / 90)).toBeCloseTo(twoSmall, 1);
    expect(vrPointerSmoothBlendTimed(0.2, 0.035, 1 / 72)).toBe(1);
    expect(vrPointerSmoothBlendTimed(0, 0.035, 1 / 45)).toBeCloseTo(1 - 0.8 ** 2);
  });
});
