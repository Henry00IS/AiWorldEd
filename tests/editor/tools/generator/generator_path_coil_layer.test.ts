import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import {
  GeneratorPathCoilLayer,
  generatorPathCoilFacing,
  generatorPathCoilStrokes,
  type GeneratorPathCoilWorld,
} from '@/editor/tools/generator/generator_path_coil_layer.js';

/**
 * Makes a 200 by 100 pixel pane whose camera looks down -Z at the origin.
 *
 * @param orthographic True for an orthographic camera.
 * @returns Pane.
 */
function pane(orthographic: boolean): EditorViewportPickContext {
  const camera = orthographic
    ? new THREE.OrthographicCamera(-4, 4, 2, -2, 0.1, 100)
    : new THREE.PerspectiveCamera(60, 2, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const pickElement = document.createElement('div');
  pickElement.getBoundingClientRect = () => new DOMRect(0, 0, 200, 100);
  return { camera, pickElement };
}

/**
 * Makes a coil of whole turns round the X axis from -2 to 2.
 *
 * @param turns Turns.
 * @returns Coil in the world.
 */
function coil(turns: number): GeneratorPathCoilWorld {
  const steps = turns * 24;
  const centres = Array.from({ length: steps + 1 }, (_, step) => new THREE.Vector3(-2 + (4 * step) / steps, 0, 0));
  const points = centres.map((centre, step) => {
    const angle = (step / 24) * Math.PI * 2;
    return centre.clone().add(new THREE.Vector3(0, Math.cos(angle) * 0.5, Math.sin(angle) * 0.5));
  });
  return { points, centres };
}

afterEach(() => document.body.replaceChildren());

describe('Twist coils on screen', () => {
  for (const orthographic of [true, false])
    it(`tells the near side of a path from the far side in a ${orthographic ? 'flat' : 'perspective'} view`, () => {
      const view = pane(orthographic);
      expect(generatorPathCoilFacing(view, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 0.5))).toBe(true);
      expect(generatorPathCoilFacing(view, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -0.5))).toBe(false);
    });

  it('splits a coil into a stroke in front and one behind, one move per pass', () => {
    const strokes = generatorPathCoilStrokes(pane(true), coil(3));
    expect(strokes.front.split('M')).toHaveLength(1 + 3);
    expect(strokes.back.split('M').length).toBeGreaterThanOrEqual(1 + 3);
    expect(`${strokes.front}${strokes.back}`).not.toMatch(/NaN|Infinity/);
  });

  it('draws nothing for a coil out of view, and nothing for a coil of one point', () => {
    const far = coil(1);
    const away = { points: far.points.map((point) => point.clone().setZ(point.z + 50)), centres: far.centres };
    expect(generatorPathCoilStrokes(pane(false), away)).toEqual({ front: '', back: '' });
    expect(
      generatorPathCoilStrokes(pane(true), { points: [new THREE.Vector3()], centres: [new THREE.Vector3()] }),
    ).toEqual({ front: '', back: '' });
  });

  it('keeps two strokes a coil however many turns it makes, and hides strokes not drawn', () => {
    const layer = new GeneratorPathCoilLayer();
    const view = pane(true);
    layer.draw(view, 'a', coil(10), '#a77bff');
    layer.hideOthers();
    const strokes = [...document.querySelectorAll<SVGPathElement>('path[data-path-coil]')];
    expect(strokes).toHaveLength(2);
    expect(strokes.every((each) => each.style.display === '' && each.getAttribute('stroke') === '#a77bff')).toBe(true);
    layer.hideOthers();
    expect(strokes.every((each) => each.style.display === 'none')).toBe(true);
    layer.dispose();
    expect(document.querySelector('svg')).toBeNull();
  });
});
