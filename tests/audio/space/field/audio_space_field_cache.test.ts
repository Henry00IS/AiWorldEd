import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  AUDIO_SPACE_FIELD_CELL_MAXIMUM,
  AUDIO_SPACE_FIELD_IDLE_FREE_MS,
  AUDIO_SPACE_FIELD_SWEEP_PER_FRAME,
  AudioSpaceFieldCache,
  packFieldCellKey,
} from '@/audio/space/field/audio_space_field_cache.js';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

describe('AudioSpaceFieldCache', () => {
  it('keys points of one 2 m cell together and neighbours apart, even far from the origin', () => {
    expect(packFieldCellKey(at(0.1, 0.1, 0.1))).toBe(packFieldCellKey(at(1.9, 1.9, 1.9)));
    expect(packFieldCellKey(at(-0.1, 0, 0))).not.toBe(packFieldCellKey(at(0.1, 0, 0)));
    expect(packFieldCellKey(at(0, 2.1, 0))).not.toBe(packFieldCellKey(at(0, 0, 2.1)));
    expect(packFieldCellKey(at(50000, -3000, 70000))).not.toBe(packFieldCellKey(at(50002, -3000, 70000)));
    expect(Number.isFinite(packFieldCellKey(at(Number.NaN, 1e30, -1e30)))).toBe(true);
  });

  it('frees the least recently heard cell to stay under the cap', () => {
    const cache = new AudioSpaceFieldCache();
    const freed = vi.fn();
    for (let index = 0; index < AUDIO_SPACE_FIELD_CELL_MAXIMUM; index++) {
      cache.cellAt(at(index * 2, 0, 0), freed).lastHeardMs = index === 7 ? -1 : index;
    }
    cache.cellAt(at(-10, 0, 0), freed);
    expect(cache.getCellCount()).toBe(AUDIO_SPACE_FIELD_CELL_MAXIMUM);
    expect(freed).toHaveBeenCalledTimes(1);
    expect(freed.mock.calls[0]?.[0].key).toBe(packFieldCellKey(at(14, 0, 0)));
  });

  it('frees cells nobody heard for a long time a few per frame', () => {
    const cache = new AudioSpaceFieldCache();
    for (let index = 0; index < 100; index++) cache.cellAt(at(index * 2, 0, 0), vi.fn()).lastHeardMs = 0;
    cache.cellAt(at(0, 10, 0), vi.fn()).lastHeardMs = AUDIO_SPACE_FIELD_IDLE_FREE_MS;
    cache.sweep(AUDIO_SPACE_FIELD_IDLE_FREE_MS + 1, vi.fn());
    expect(cache.getCellCount()).toBe(101 - AUDIO_SPACE_FIELD_SWEEP_PER_FRAME);
    for (let frame = 0; frame < 10; frame++) cache.sweep(AUDIO_SPACE_FIELD_IDLE_FREE_MS + 1, vi.fn());
    expect(cache.getCellCount()).toBe(1);
  });

  it('marks only cells near a change stale', () => {
    const cache = new AudioSpaceFieldCache();
    const near = cache.cellAt(at(3, 1, 0), vi.fn());
    near.origin.set(3, 1, 0);
    const far = cache.cellAt(at(40, 1, 0), vi.fn());
    far.origin.set(40, 1, 0);
    const stale = vi.fn();
    cache.markStaleNear(new THREE.Sphere(at(0, 0, 0), 2), stale);
    expect(near.stale).toBe(true);
    expect(far.stale).toBe(false);
    expect(stale).toHaveBeenCalledTimes(1);
  });
});
