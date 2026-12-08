import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  GENERATOR_PATH_COIL_MIN_RADIUS_PX,
  generatorPathCoilScreen,
  generatorPathCoilWiden,
} from '@/editor/tools/generator/generator_path_coil_screen.js';
import type { GeneratorPathCoilWorld } from '@/editor/tools/generator/generator_path_coil_layer.js';

/**
 * Returns a pane 200 by 100 pixels at the client origin, showing 4 by 2 world
 * units through an orthographic camera at z = 10 looking down -Z, so one unit
 * is 50 pixels and the view reaches from z = 9.9 to z = -10.
 *
 * @returns Pane.
 */
function pane() {
  const pickElement = document.createElement('div');
  vi.spyOn(pickElement, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 100));
  const camera = new THREE.OrthographicCamera(-2, 2, 1, -1, 0.1, 20);
  camera.position.set(0, 0, 10);
  camera.updateMatrixWorld(true);
  return { camera, pickElement };
}

/**
 * Returns a coil of one turn round a straight run of path points, offset by a
 * radius about the run.
 *
 * @param from Start of the run.
 * @param to End of the run.
 * @param radius Radius.
 * @param across Two unit ways across the run the coil turns in.
 * @returns Coil.
 */
function coil(
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  across: [THREE.Vector3, THREE.Vector3],
): GeneratorPathCoilWorld {
  const count = 25;
  const centres = Array.from({ length: count }, (_, index) => from.clone().lerp(to, index / (count - 1)));
  const points = centres.map((centre, index) => {
    const angle = (index / (count - 1)) * Math.PI * 2;
    return centre
      .clone()
      .addScaledVector(across[0], Math.cos(angle) * radius)
      .addScaledVector(across[1], Math.sin(angle) * radius);
  });
  return { points, centres };
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

describe('generatorPathCoilScreen', () => {
  it('measures a coil across the screen at its middle, with the way up across the path', () => {
    const view = pane();
    const screen = generatorPathCoilScreen(
      view,
      coil(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0), 0.2, [Y, Z]),
    );
    expect(screen?.index).toBe(12);
    expect([screen?.x, screen?.y]).toEqual([100, 50]);
    expect(screen?.radius).toBeCloseTo(10);
    expect(screen?.span).toBeCloseTo(100);
    expect(screen?.up[0]).toBeCloseTo(0);
    expect(screen?.up[1]).toBeCloseTo(-1);
  });

  it('points the label way up the screen for a path running down it', () => {
    const view = pane();
    const screen = generatorPathCoilScreen(
      view,
      coil(new THREE.Vector3(0.5, 0.5, 0), new THREE.Vector3(-0.5, -0.5, 0), 0.2, [Z, X]),
    );
    expect(screen!.up[1]).toBeLessThan(0);
    expect(Math.hypot(...screen!.up)).toBeCloseTo(1);
  });

  it('measures a coil that turns toward the camera as wide as one facing it', () => {
    const view = pane();
    const screen = generatorPathCoilScreen(
      view,
      coil(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0), 0.2, [Z, Z]),
    );
    expect(screen?.radius).toBeCloseTo(10);
  });

  it('falls back to a sample in view for a path seen end on whose middle lies past the view', () => {
    const view = pane();
    const screen = generatorPathCoilScreen(
      view,
      coil(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -40), 0.4, [X, Y]),
    );
    expect(screen).not.toBeNull();
    expect(screen!.index).toBeLessThan(12);
    expect([screen!.x, screen!.y]).toEqual([100, 50]);
    expect(screen!.span).toBeCloseTo(0);
    expect(screen!.up).toEqual([0, -1]);
    expect(screen!.radius).toBeCloseTo(20);
  });

  it('gives nothing for a coil wholly out of view', () => {
    const view = pane();
    expect(
      generatorPathCoilScreen(view, coil(new THREE.Vector3(5, 0, 0), new THREE.Vector3(7, 0, 0), 0.2, [Y, Z])),
    ).toBeNull();
  });
});

describe('generatorPathCoilWiden', () => {
  it('widens a coil narrower than the smallest readable radius about its path', () => {
    const narrow = coil(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0), 0.02, [Y, Z]);
    const wide = generatorPathCoilWiden(narrow, 1);
    expect(wide.centres).toBe(narrow.centres);
    const radii = wide.points.map((point, index) => point.distanceTo(wide.centres[index]!));
    expect(radii.every((radius) => Math.abs(radius - 0.02 * GENERATOR_PATH_COIL_MIN_RADIUS_PX) < 1e-9)).toBe(true);
  });

  it.each([GENERATOR_PATH_COIL_MIN_RADIUS_PX, 40, 0, -1, Number.NaN])(
    'keeps the coil as it is at a radius of %d pixels',
    (radius) => {
      const same = coil(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0), 0.2, [Y, Z]);
      expect(generatorPathCoilWiden(same, radius)).toBe(same);
    },
  );
});
