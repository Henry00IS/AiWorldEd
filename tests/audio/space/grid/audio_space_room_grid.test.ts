import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AudioSpaceFrameBudget } from '@/audio/space/budget/audio_space_frame_budget.js';
import { AudioSpaceRoomGrid } from '@/audio/space/grid/audio_space_room_grid.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import {
  addTestBrush,
  createTestSolidWorld,
  createTwoRoomWorld,
  settleTestGrid,
} from './audio_space_grid_test_world.js';

const roomACenter = new THREE.Vector3(3, 1.5, 3);
const roomBCenter = new THREE.Vector3(9.5, 1.5, 3);

/**
 * Settles a fresh grid on a world with the listener in room A.
 *
 * @param solid Test world.
 * @returns Settled grid.
 */
function settledGrid(solid: ReturnType<typeof createTestSolidWorld>): AudioSpaceRoomGrid {
  const grid = new AudioSpaceRoomGrid();
  settleTestGrid(grid, solid, roomACenter);
  return grid;
}

describe('AudioSpaceRoomGrid', () => {
  it('splits two closed rooms behind a wall into separate enclosed rooms without portals', () => {
    const grid = settledGrid(createTwoRoomWorld(false));
    const map = grid.getMap();
    const roomA = grid.roomAt(roomACenter);
    const roomB = grid.roomAt(roomBCenter);
    expect(roomA).toBeGreaterThan(0);
    expect(roomB).toBeGreaterThan(0);
    expect(roomA).not.toBe(roomB);
    expect(map?.getRoom(roomA)?.enclosed).toBe(true);
    expect(map?.getRoom(roomA)?.volume).toBeGreaterThan(80);
    expect(map?.portals).toHaveLength(0);
    expect(grid.roomAt(new THREE.Vector3(6.25, 1.5, 3))).toBe(0);
  });

  it('finds a portal at a door between two rooms', () => {
    const grid = settledGrid(createTwoRoomWorld(true));
    const map = grid.getMap();
    const roomA = grid.roomAt(roomACenter);
    const roomB = grid.roomAt(roomBCenter);
    expect(roomA).not.toBe(roomB);
    const portals = map?.portalsOf(roomA) ?? [];
    expect(portals).toHaveLength(1);
    const portal = portals[0];
    expect(portal?.center.x).toBeGreaterThan(5);
    expect(portal?.center.x).toBeLessThan(7.5);
    expect(portal?.center.z).toBeGreaterThan(2);
    expect(portal?.center.z).toBeLessThan(4);
    expect(portal?.area).toBeGreaterThan(0.2);
    expect(portal?.area).toBeLessThan(5);
  });

  it('keeps a hall with a row of pillars and a niche as one room', () => {
    const solid = createTestSolidWorld();
    addTestBrush(solid, new THREE.Vector3(0, 0, 0), new THREE.Vector3(12, 4, 12));
    addTestBrush(solid, new THREE.Vector3(4, 0, 12), new THREE.Vector3(6, 2.5, 13));
    for (let index = 0; index < 4; index++) {
      const x = 1.5 + index * 3;
      addTestBrush(solid, new THREE.Vector3(x, 0, 5.75), new THREE.Vector3(x + 0.5, 4, 6.25), SolidOperation.Additive);
    }
    const grid = new AudioSpaceRoomGrid();
    settleTestGrid(grid, solid, new THREE.Vector3(3, 1.5, 3));
    const room = grid.roomAt(new THREE.Vector3(3, 1.5, 3));
    expect(room).toBeGreaterThan(0);
    expect(grid.roomAt(new THREE.Vector3(9, 1.5, 9))).toBe(room);
    expect(grid.roomAt(new THREE.Vector3(5, 1.25, 12.5))).toBe(room);
  });

  it('keeps a closed chamber apart from the big room around it', () => {
    const solid = createTestSolidWorld();
    addTestBrush(solid, new THREE.Vector3(0, 0, 0), new THREE.Vector3(14, 5, 14));
    addTestBrush(solid, new THREE.Vector3(5, 0, 5), new THREE.Vector3(9, 3, 9), SolidOperation.Additive);
    addTestBrush(solid, new THREE.Vector3(5.5, 0.5, 5.5), new THREE.Vector3(8.5, 2.5, 8.5));
    const grid = new AudioSpaceRoomGrid();
    settleTestGrid(grid, solid, new THREE.Vector3(2, 1.5, 2));
    const hall = grid.roomAt(new THREE.Vector3(2, 1.5, 2));
    const chamber = grid.roomAt(new THREE.Vector3(7, 1.5, 7));
    expect(hall).toBeGreaterThan(0);
    expect(chamber).toBeGreaterThan(0);
    expect(chamber).not.toBe(hall);
    expect(grid.getMap()?.portals).toHaveLength(0);
  });

  it('joins the rooms once the wall between them is deleted, and reclassifies only nearby bricks', () => {
    const solid = createTwoRoomWorld(false);
    const grid = settledGrid(solid);
    expect(grid.roomAt(roomACenter)).not.toBe(grid.roomAt(roomBCenter));
    addTestBrush(solid, new THREE.Vector3(5.5, 0, 0), new THREE.Vector3(7, 3, 6));
    const frames = settleTestGrid(grid, solid, roomACenter);
    expect(grid.roomAt(roomACenter)).toBe(grid.roomAt(roomBCenter));
    expect(frames).toBeGreaterThan(0);
    const brush = solid.model.getBrushes().at(-1);
    solid.model.removeBrush(brush?.id ?? '', true, false);
    settleTestGrid(grid, solid, roomACenter);
    expect(grid.roomAt(roomACenter)).not.toBe(grid.roomAt(roomBCenter));
  });

  it('follows the listener, keeps rooms deterministic, and holds memory constant', () => {
    const solid = createTwoRoomWorld(true);
    const near = settledGrid(solid);
    const moved = new AudioSpaceRoomGrid();
    settleTestGrid(moved, solid, new THREE.Vector3(-30, 1.5, 3));
    settleTestGrid(moved, solid, roomBCenter);
    const nearMap = near.getMap();
    const movedMap = moved.getMap();
    expect(movedMap?.portals).toHaveLength(nearMap?.portals.length ?? -1);
    expect(movedMap?.getRoom(moved.roomAt(roomBCenter))?.volume).toBe(
      nearMap?.getRoom(near.roomAt(roomBCenter))?.volume,
    );
    expect(moved.getMemoryBytes()).toBe(near.getMemoryBytes());
    expect(near.getMemoryBytes()).toBeLessThan(6 * 1024 * 1024);
  });

  it('holds no buffers in an empty world and does no work while editing', () => {
    const empty = new AudioSpaceRoomGrid();
    settleTestGrid(empty, null, roomACenter);
    expect(empty.getMemoryBytes()).toBe(0);
    expect(empty.roomAt(roomACenter)).toBe(0);
    const grid = new AudioSpaceRoomGrid();
    grid.refresh([createTwoRoomWorld(false).model]);
    const budget = new AudioSpaceFrameBudget(() => 0, 1000);
    budget.begin(16, true);
    grid.work(budget, roomACenter);
    expect(grid.getMap()).toBeNull();
    expect(grid.isIdle()).toBe(false);
  });

  it('ignores brushes far outside the window in a huge world', () => {
    const solid = createTwoRoomWorld(false);
    for (let index = 0; index < 50; index++) {
      const x = 500 + index * 40;
      addTestBrush(solid, new THREE.Vector3(x, 0, 0), new THREE.Vector3(x + 10, 3, 10));
    }
    const grid = settledGrid(solid);
    expect(grid.roomAt(roomACenter)).not.toBe(grid.roomAt(roomBCenter));
    expect(grid.roomAt(new THREE.Vector3(505, 1.5, 5))).toBe(0);
  });
});
