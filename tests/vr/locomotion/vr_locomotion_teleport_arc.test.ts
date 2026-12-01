import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VrLocomotionTeleportArc, type VrTeleportRaycaster } from '@/vr/locomotion/vr_locomotion_teleport_arc.js';

/**
 * Builds a raycaster that hits one plane.
 *
 * @param normal Plane normal.
 * @param constant Plane constant.
 * @returns Raycaster.
 */
function planeRaycaster(normal: THREE.Vector3, constant: number): VrTeleportRaycaster {
  const plane = new THREE.Plane(normal.clone().normalize(), constant);
  return {
    raycastNearest: (origin, direction, maxDistance) => {
      const ray = new THREE.Ray(origin, direction);
      const point = ray.intersectPlane(plane, new THREE.Vector3());
      if (!point || point.distanceTo(origin) > maxDistance) return null;
      return { point, normal: plane.normal.clone() };
    },
  };
}

describe('VrLocomotionTeleportArc', () => {
  it('lands a forward throw on flat ground ahead and below', () => {
    const arc = new VrLocomotionTeleportArc();
    const direction = new THREE.Vector3(0, 0.5, -1).normalize();
    arc.compute(new THREE.Vector3(0, 1.2, 0), direction, planeRaycaster(new THREE.Vector3(0, 1, 0), 0));
    expect(arc.hasHit).toBe(true);
    expect(arc.isValid).toBe(true);
    expect(arc.target.y).toBeCloseTo(0);
    expect(arc.target.z).toBeLessThan(-3);
    expect(arc.pointCount).toBeGreaterThan(2);
    expect(arc.points[0]).toBe(0);
    expect(arc.points[1]).toBeCloseTo(1.2);
  });

  it('rejects a wall', () => {
    const arc = new VrLocomotionTeleportArc();
    arc.compute(
      new THREE.Vector3(0, 1.2, 0),
      new THREE.Vector3(0, 0, -1),
      planeRaycaster(new THREE.Vector3(0, 0, 1), 2),
    );
    expect(arc.hasHit).toBe(true);
    expect(arc.isValid).toBe(false);
  });

  it('gives up without ground below the grid plane', () => {
    const arc = new VrLocomotionTeleportArc();
    arc.compute(new THREE.Vector3(0, -5, 0), new THREE.Vector3(0, 1, 0), { raycastNearest: () => null });
    expect(arc.hasHit).toBe(false);
    expect(arc.isValid).toBe(false);
  });

  it('lands on the grid plane over an empty level, but not over a pit', () => {
    const arc = new VrLocomotionTeleportArc();
    const direction = new THREE.Vector3(0, 0.3, -1).normalize();
    arc.compute(new THREE.Vector3(0, 1.2, 0), direction, { raycastNearest: () => null });
    expect(arc.isValid).toBe(true);
    expect(arc.target.y).toBe(0);
    expect(arc.target.z).toBeLessThan(-2);
    const pitFloor = planeRaycaster(new THREE.Vector3(0, 1, 0), 10);
    arc.compute(new THREE.Vector3(0, 1.2, 0), direction, pitFloor);
    expect(arc.target.y).toBeCloseTo(-10);
  });
});
