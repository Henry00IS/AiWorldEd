import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  ProjectHistoryThumbnailTaker,
  projectHistoryThumbnailCrop,
} from '@/project/history/thumbnail/project_history_thumbnail.js';

describe('project history thumbnail crop', () => {
  it('takes the centre square of the view in canvas pixels', () => {
    const bounds = new DOMRect(10, 20, 1000, 500);
    expect(projectHistoryThumbnailCrop(new DOMRect(510, 20, 500, 300), bounds, 2000)).toEqual({
      x: 1200,
      y: 0,
      side: 600,
    });
    expect(projectHistoryThumbnailCrop(new DOMRect(10, 20, 200, 400), bounds, 1000)).toEqual({
      x: 0,
      y: 100,
      side: 200,
    });
  });
});

describe('project history thumbnail taker', () => {
  it('takes nothing and touches nothing while paused', async () => {
    const afterRender = vi.fn();
    const renderer = vi.fn();
    const taker = new ProjectHistoryThumbnailTaker({
      canvas: () => document.createElement('canvas'),
      viewports: () => [],
      afterRender,
      isPaused: () => true,
      renderer: renderer as unknown as () => THREE.WebGLRenderer,
      scene: () => new THREE.Scene(),
      world: () => new THREE.Group(),
    });
    expect(await taker.take()).toBeNull();
    expect(afterRender).not.toHaveBeenCalled();
    expect(renderer).not.toHaveBeenCalled();
  });
});
