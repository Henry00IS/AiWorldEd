import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TransformExecutor } from '@/transform/core/transform_executor.js';
import { GridSnap } from '@/transform/snap/grid_snap.js';
import { GizmoAxis } from '@/types/transform_mode.js';
import {
  GroupTransformChain,
  groupTransformBuildChain,
  groupTransformChains,
  groupTransformCreateBrushMesh,
  groupTransformWorldVertices,
} from './group_transform_fixture.js';

/** World tolerance for vertex positions. */
const VERTEX_TOLERANCE = 1e-9;

/**
 * Builds a brush mesh inside a chain and returns it with its start state maps.
 *
 * @param chain Group chain.
 * @returns Mesh, its world vertices, and pre-drag maps.
 */
function createBrushInsideChain(chain: GroupTransformChain): {
  mesh: THREE.Mesh;
  verticesBefore: THREE.Vector3[];
  positions: Map<THREE.Object3D, THREE.Vector3>;
  quaternions: Map<THREE.Object3D, THREE.Quaternion>;
  scales: Map<THREE.Object3D, THREE.Vector3>;
} {
  const { innermost } = groupTransformBuildChain(chain);
  const mesh = groupTransformCreateBrushMesh(innermost, new THREE.Vector3(0.75, 1.5, -1.25));
  return {
    mesh,
    verticesBefore: groupTransformWorldVertices(mesh),
    positions: new Map([[mesh as THREE.Object3D, mesh.position.clone()]]),
    quaternions: new Map([[mesh as THREE.Object3D, mesh.quaternion.clone()]]),
    scales: new Map([[mesh as THREE.Object3D, mesh.scale.clone()]]),
  };
}

/**
 * Asserts every world vertex equals its start position mapped by a function.
 *
 * @param mesh Transformed mesh.
 * @param verticesBefore World vertices at drag start.
 * @param expectedFromStart Maps a start vertex to where it must end up.
 */
function expectWorldVerticesMapped(
  mesh: THREE.Mesh,
  verticesBefore: THREE.Vector3[],
  expectedFromStart: (start: THREE.Vector3) => THREE.Vector3,
): void {
  const verticesAfter = groupTransformWorldVertices(mesh);
  verticesBefore.forEach((start, index) => {
    expect(verticesAfter[index]!.distanceTo(expectedFromStart(start))).toBeLessThan(VERTEX_TOLERANCE);
  });
}

describe('Move inside transformed groups', () => {
  groupTransformChains().forEach((chain) => {
    it(`moves every vertex by exactly the world delta (${chain.name})`, () => {
      const brush = createBrushInsideChain(chain);
      const executor = new TransformExecutor(new GridSnap(false, 1));
      const worldDelta = new THREE.Vector3(1.5, -0.25, 3);
      executor.applyAbsoluteTranslation([brush.mesh], brush.positions, worldDelta);
      expectWorldVerticesMapped(brush.mesh, brush.verticesBefore, (start) => start.clone().add(worldDelta));
    });

    it(`moves by the grid-snapped world delta with snap on (${chain.name})`, () => {
      const brush = createBrushInsideChain(chain);
      const executor = new TransformExecutor(new GridSnap(true, 0.25));
      executor.applyAbsoluteTranslation([brush.mesh], brush.positions, new THREE.Vector3(0.37, 0.1, -0.62));
      const snappedDelta = new THREE.Vector3(0.25, 0, -0.5);
      expectWorldVerticesMapped(brush.mesh, brush.verticesBefore, (start) => start.clone().add(snappedDelta));
    });
  });

  it('keeps a grid local position exact inside a group that is only moved', () => {
    const chain = groupTransformChains().find((candidate) => candidate.name === 'moved')!;
    const brush = createBrushInsideChain(chain);
    const executor = new TransformExecutor(new GridSnap(true, 0.25));
    executor.applyAbsoluteTranslation([brush.mesh], brush.positions, new THREE.Vector3(0.26, 0, 0));
    expect(brush.mesh.position.x).toBe(brush.positions.get(brush.mesh)!.x + 0.25);
  });
});

describe('Rotate inside transformed groups', () => {
  groupTransformChains().forEach((chain) => {
    it(`spins the brush around the world pivot (${chain.name})`, () => {
      const brush = createBrushInsideChain(chain);
      const executor = new TransformExecutor(new GridSnap(false, 1));
      const pivot = brush.mesh.getWorldPosition(new THREE.Vector3());
      const axis = new THREE.Vector3(0.2, 1, -0.3).normalize();
      const angle = chain.uniformScale ? 0.8 : Math.PI;
      const rotation = new THREE.Quaternion().setFromAxisAngle(axis, angle);
      executor.applyAbsoluteRotation([brush.mesh], brush.positions, brush.quaternions, pivot, axis, angle);
      if (!chain.uniformScale) {
        expect(brush.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(pivot)).toBeLessThan(VERTEX_TOLERANCE);
        return;
      }
      expectWorldVerticesMapped(brush.mesh, brush.verticesBefore, (start) =>
        start.clone().sub(pivot).applyQuaternion(rotation).add(pivot),
      );
    });

    it(`orbits an off-centre pivot without flying away (${chain.name})`, () => {
      const brush = createBrushInsideChain(chain);
      const executor = new TransformExecutor(new GridSnap(false, 1));
      const origin = brush.mesh.getWorldPosition(new THREE.Vector3());
      const pivot = origin.clone().add(new THREE.Vector3(3, 0, -2));
      const axis = new THREE.Vector3(0, 1, 0);
      executor.applyAbsoluteRotation([brush.mesh], brush.positions, brush.quaternions, pivot, axis, Math.PI / 2);
      const expectedOrigin = origin
        .clone()
        .sub(pivot)
        .applyAxisAngle(axis, Math.PI / 2)
        .add(pivot);
      expect(brush.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(expectedOrigin)).toBeLessThan(
        VERTEX_TOLERANCE,
      );
    });
  });
});

describe('Axis scale inside transformed groups', () => {
  groupTransformChains().forEach((chain) => {
    it(`keeps the brush origin on the scale pivot (${chain.name})`, () => {
      const brush = createBrushInsideChain(chain);
      const executor = new TransformExecutor(new GridSnap(false, 1));
      const pivot = brush.mesh.getWorldPosition(new THREE.Vector3());
      const worldAxis = new THREE.Vector3(1, 0, 0);
      executor.applyAbsoluteScale([brush.mesh], brush.positions, brush.scales, pivot, worldAxis, 2, GizmoAxis.X);
      expect(brush.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(pivot)).toBeLessThan(VERTEX_TOLERANCE);
      expect(brush.mesh.scale.x).toBeCloseTo(brush.scales.get(brush.mesh)!.x * 2, 12);
    });
  });
});
