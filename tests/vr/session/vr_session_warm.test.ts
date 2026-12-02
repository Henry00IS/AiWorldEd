import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { VrSessionWarm, vrSessionWarmObjects } from '@/vr/session/vr_session_warm.js';

/**
 * Builds a fake renderer that records compiled objects.
 *
 * @param isParallel Whether parallel shader compilation is offered.
 * @returns Renderer and the compiled list.
 */
function fakeRenderer(isParallel: boolean): { renderer: THREE.WebGLRenderer; compiled: THREE.Object3D[] } {
  const compiled: THREE.Object3D[] = [];
  const renderer = {
    getContext: () => ({ getExtension: () => (isParallel ? {} : null) }),
    compileAsync: (object: THREE.Object3D) => {
      compiled.push(object);
      return Promise.resolve(object);
    },
  } as unknown as THREE.WebGLRenderer;
  return { renderer, compiled };
}

/**
 * Builds a group with three meshes, two sharing a material.
 *
 * @returns Group.
 */
function helpersBuild(): THREE.Group {
  const group = new THREE.Group();
  const shared = new THREE.MeshBasicMaterial();
  const geometry = new THREE.BoxGeometry();
  group.add(new THREE.Mesh(geometry, shared), new THREE.Mesh(geometry, shared));
  const hidden = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
  hidden.visible = false;
  group.add(hidden);
  return group;
}

/**
 * Builds a warm-up over a fresh group.
 *
 * @param isParallel Whether parallel shader compilation is offered.
 * @returns Warm-up, group and compiled list.
 */
function warmBuild(isParallel: boolean): { warm: VrSessionWarm; group: THREE.Group; compiled: THREE.Object3D[] } {
  const { renderer, compiled } = fakeRenderer(isParallel);
  const group = helpersBuild();
  const scene = new THREE.Scene();
  const warm = new VrSessionWarm(
    { renderer: () => renderer, scene: () => scene },
    group,
    new THREE.PerspectiveCamera(),
  );
  return { warm, group, compiled };
}

describe('VrSessionWarm', () => {
  it('picks one object per material, hidden ones too', () => {
    expect(vrSessionWarmObjects(helpersBuild())).toHaveLength(2);
  });

  it('spreads compiles one per frame without parallel compilation, then shows', async () => {
    const { warm, group, compiled } = warmBuild(false);
    const done = warm.begin();
    expect(group.visible).toBe(false);
    warm.step();
    expect(compiled).toHaveLength(1);
    warm.step();
    await done;
    expect(compiled).toHaveLength(2);
    expect(group.visible).toBe(true);
    expect(warm.isWarming()).toBe(false);
  });

  it('compiles everything at once with parallel compilation', async () => {
    const { warm, group, compiled } = warmBuild(true);
    const done = warm.begin();
    warm.step();
    await done;
    expect(compiled).toHaveLength(2);
    expect(group.visible).toBe(true);
  });

  it('shows anyway after the time limit', async () => {
    vi.useFakeTimers();
    const { warm, group } = warmBuild(false);
    const done = warm.begin();
    vi.advanceTimersByTime(3000);
    await done;
    expect(group.visible).toBe(true);
    vi.useRealTimers();
  });

  it('skips objects that fail to compile and still finishes', async () => {
    const { warm, group } = warmBuild(true);
    const renderer = { getContext: () => ({ getExtension: () => ({}) }), compileAsync: vi.fn() };
    renderer.compileAsync.mockImplementationOnce(() => {
      throw new Error('shader error');
    });
    renderer.compileAsync.mockImplementation(() => Promise.reject(new Error('link error')));
    const broken = new VrSessionWarm(
      { renderer: () => renderer as unknown as THREE.WebGLRenderer, scene: () => new THREE.Scene() },
      group,
      new THREE.PerspectiveCamera(),
    );
    const done = broken.begin();
    broken.step();
    broken.step();
    await done;
    expect(renderer.compileAsync).toHaveBeenCalledTimes(2);
    expect(group.visible).toBe(true);
    expect(warm.isWarming()).toBe(false);
  });

  it('does nothing when stepped while not warming', () => {
    const { warm, compiled } = warmBuild(true);
    warm.step();
    expect(compiled).toHaveLength(0);
  });
});
