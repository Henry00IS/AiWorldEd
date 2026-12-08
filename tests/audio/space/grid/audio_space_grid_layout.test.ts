import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AUDIO_SPACE_GRID_CELL_SIZE, AudioSpaceGridLayout } from '@/audio/space/grid/audio_space_grid_layout.js';

describe('AudioSpaceGridLayout', () => {
  it('maps a world point to its cell and back to the cell centre', () => {
    const layout = new AudioSpaceGridLayout();
    layout.placeAround(new THREE.Vector3(3, 1, -7));
    const point = new THREE.Vector3(3.3, 1.1, -6.8);
    const index = layout.indexOfWorld(point);
    expect(index).toBeGreaterThanOrEqual(0);
    const center = layout.readCellPoint(index, 0.5, 0.5, 0.5, new THREE.Vector3());
    expect(Math.abs(center.x - point.x)).toBeLessThanOrEqual(AUDIO_SPACE_GRID_CELL_SIZE / 2);
    expect(Math.abs(center.z - point.z)).toBeLessThanOrEqual(AUDIO_SPACE_GRID_CELL_SIZE / 2);
    expect(layout.indexOfWorld(new THREE.Vector3(500, 1, 0))).toBe(-1);
  });

  it('moves only after the focus drifts, by whole bricks', () => {
    const layout = new AudioSpaceGridLayout();
    layout.placeAround(new THREE.Vector3(0, 0, 0));
    const shift = { x: 0, y: 0, z: 0 };
    expect(layout.followFocus(new THREE.Vector3(3, 0, 0), shift)).toBe(false);
    expect(layout.followFocus(new THREE.Vector3(20, 0, 0), shift)).toBe(true);
    expect(shift).toEqual({ x: 5, y: 0, z: 0 });
  });

  it('lists only neighbours inside the window', () => {
    const layout = new AudioSpaceGridLayout();
    const neighbours = new Int32Array(6);
    expect(layout.readFaceNeighbours(0, neighbours)).toBe(3);
    expect(layout.readFaceNeighbours(layout.cellIndex(5, 5, 5), neighbours)).toBe(6);
    expect(layout.isOnBorder(0)).toBe(true);
    expect(layout.isOnBorder(layout.cellIndex(5, 5, 5))).toBe(false);
  });
});
