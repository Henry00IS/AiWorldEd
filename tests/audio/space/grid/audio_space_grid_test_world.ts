import * as THREE from 'three';
import { AudioSpaceFrameBudget } from '@/audio/space/budget/audio_space_frame_budget.js';
import { AudioSpaceRoomGrid } from '@/audio/space/grid/audio_space_room_grid.js';
import { AudioSpaceRayScene } from '@/audio/space/ray/audio_space_ray_scene.js';
import { SolidBrushVisual } from '@/solid/model/solid_brush_visual.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';

/** A solid model in a world group. */
export interface TestSolidWorld {
  world: THREE.Group;
  model: SolidModel;
}

/** Most frames a grid test runs before giving up. */
const MAX_TEST_FRAMES = 4000;

/**
 * Creates an inverted-world solid model (solid everywhere until carved).
 *
 * @returns World and model.
 */
export function createTestSolidWorld(): TestSolidWorld {
  const world = new THREE.Group();
  const model = new SolidModel('Rooms');
  world.add(model.root);
  model.setInvertedWorld(true);
  return { world, model };
}

/**
 * Adds an axis-aligned box brush between two corners.
 *
 * @param solid Test world.
 * @param min Lower corner.
 * @param max Upper corner.
 * @param operation Brush operation (carves by default).
 * @returns Brush instance.
 */
export function addTestBrush(
  solid: TestSolidWorld,
  min: THREE.Vector3,
  max: THREE.Vector3,
  operation: SolidOperation = SolidOperation.Subtractive,
): SolidBrushInstance {
  const brush = solid.model.addBoxBrush(1, operation, null, false);
  brush.position.addVectors(min, max).multiplyScalar(0.5);
  brush.scale.subVectors(max, min);
  brush.pushTransformToMesh();
  solid.world.updateMatrixWorld(true);
  return brush;
}

/**
 * Carves two 6 x 3 x 6 rooms side by side along x with a 0.5 thick wall between
 * them (room A x 0..6, room B x 6.5..12.5), optionally with a door.
 *
 * @param withDoor Whether to carve a 1 x 2 door through the wall.
 * @returns Test world.
 */
export function createTwoRoomWorld(withDoor: boolean): TestSolidWorld {
  const solid = createTestSolidWorld();
  addTestBrush(solid, new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6));
  addTestBrush(solid, new THREE.Vector3(6.5, 0, 0), new THREE.Vector3(12.5, 3, 6));
  if (withDoor) {
    addTestBrush(solid, new THREE.Vector3(5.9, 0, 2.5), new THREE.Vector3(6.6, 2, 3.5));
  }
  return solid;
}

/**
 * Runs a room grid until it has nothing left to do.
 *
 * @param grid Room grid.
 * @param solid Test world, or null for no solid models.
 * @param focus Listener position.
 * @returns Frames used.
 */
export function settleTestGrid(grid: AudioSpaceRoomGrid, solid: TestSolidWorld | null, focus: THREE.Vector3): number {
  const budget = new AudioSpaceFrameBudget(() => 0, 1000);
  grid.refresh(solid ? [solid.model] : []);
  for (let frame = 0; frame < MAX_TEST_FRAMES; frame++) {
    budget.begin(16, false);
    grid.work(budget, focus);
    if (grid.isIdle()) {
      return frame;
    }
  }
  throw new Error('room grid did not settle');
}

/** A compiled test world ready for rays and rooms. */
export interface TestAcousticWorld {
  scene: AudioSpaceRayScene;
  grid: AudioSpaceRoomGrid;
  meshes: THREE.Mesh[];
}

/**
 * Compiles a solid world, prepares its result meshes for rays, and settles a
 * room grid around a listener.
 *
 * @param solid Test world.
 * @param listener Listener position.
 * @returns Ray scene, room grid and meshes.
 */
export function prepareTestAcousticWorld(solid: TestSolidWorld, listener: THREE.Vector3): TestAcousticWorld {
  solid.model.rebuild(true);
  solid.world.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  solid.world.traverse((object) => {
    if (object instanceof THREE.Mesh && !SolidBrushVisual.isBrushObject(object)) {
      meshes.push(object);
    }
  });
  const scene = new AudioSpaceRayScene();
  scene.prepare(meshes);
  const grid = new AudioSpaceRoomGrid();
  settleTestGrid(grid, solid, listener);
  return { scene, grid, meshes };
}
