import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import {
  SolidScriptFacePlaneLookup,
  SolidScriptPointGrid,
  solidScriptLookupLineAway,
  solidScriptLookupListsSame,
  solidScriptLookupUnique,
} from '@/solid_script/language/solid_script_element_lookup.js';
import { SolidScriptLineLookup } from '@/solid_script/language/solid_script_line_lookup.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';

const line = (command: string, values: Record<string, string> = {}): SolidScriptLine => ({ command, values });
const END: SolidScriptLine = { command: 'end' };
const MESH = [
  line('mesh_from_solids'),
  line('cube', { size: '2, 1, 2', anchor: 'Center, Center, Center' }),
  END,
  line('select_objects'),
  line('subdivide', { levels: '2', smooth: 'No' }),
  line('select_objects'),
];

/**
 * Runs script lines and returns what they printed.
 *
 * @param lines Lines.
 * @returns Messages; the first item is the error when the run stops.
 */
function printed(lines: SolidScriptLine[]): string[] {
  const result = solidScriptProgramRun(solidScriptDocumentCreate(lines), {});
  return result.error ? [result.error.message] : result.messages;
}

/**
 * Makes points in a small mesh-sized box, with a few points not made of numbers
 * and a few far away.
 *
 * @returns Points.
 */
function points(): THREE.Vector3[] {
  let seed = 7;
  const next = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const near = Array.from({ length: 400 }, () => new THREE.Vector3(next(), next(), next()).multiplyScalar(0.001));
  const odd = [Number.NaN, Infinity, -Infinity, 1e300, 1e15].map((value) => new THREE.Vector3(value, 0, value));
  return [...near, ...near.slice(0, 50).map((point) => point.clone().addScalar(5e-7)), ...odd];
}

describe('SolidScript element lookups', () => {
  it('finds the same lowest point as reading every point', () => {
    const all = points();
    const grid = new SolidScriptPointGrid<number>();
    all.forEach((point, index) => grid.add(point, index, index));
    for (const query of all) {
      const near = (index: number): boolean => all[index]!.distanceTo(query) < 1e-6;
      expect(grid.first(query, 1e-6, near)).toBe(
        all.findIndex((_, index) => near(index)) === -1 ? undefined : all.findIndex((_, index) => near(index)),
      );
    }
  });

  it('finds the same lowest point near a line as reading every point', () => {
    const all = [
      ...points(),
      new THREE.Vector3(0.0004, 0, 0),
      new THREE.Vector3(-0.0003, 0, 0),
      new THREE.Vector3(0.0002, 3e-6, 0),
    ];
    const lookup = SolidScriptLineLookup.around<number>(all.slice(0, 400), 8);
    [...all.keys()].reverse().forEach((index) => lookup.add(all[index]!, index, index));
    const lines: [THREE.Vector3, THREE.Vector3][] = [
      [new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0)],
      [all[3]!, new THREE.Vector3(1, 2, 3).normalize()],
      [new THREE.Vector3(0.0001, -0.0002, 0), new THREE.Vector3(0, 0, 1)],
      [new THREE.Vector3(5, 5, 5), new THREE.Vector3(0, 1, 0)],
    ];
    for (const [start, direction] of lines) {
      const near = (index: number): boolean => solidScriptLookupLineAway(all[index]!, start, direction) < 1e-5;
      const expected = all.findIndex((_, index) => near(index));
      expect(lookup.first(start, direction, near)).toBe(expected === -1 ? undefined : expected);
    }
    expect(lookup.first(new THREE.Vector3(Number.NaN, 0, 0), new THREE.Vector3(1, 0, 0), () => true)).toBeNull();
    expect(lookup.first(new THREE.Vector3(), new THREE.Vector3(2, 0, 0), () => true)).toBeNull();
  });

  it('keeps one point per position like reading every kept point', () => {
    const all = points();
    const kept: THREE.Vector3[] = [];
    for (const point of all) if (!kept.some((known) => known.distanceTo(point) < 1e-6)) kept.push(point);
    expect(solidScriptLookupUnique(all, (point) => point, 1e-6)).toEqual(kept);
  });

  it('finds the lowest held plane a face may lie on, filed out of order', () => {
    const lookup = new SolidScriptFacePlaneLookup<number>();
    const normal = new THREE.Vector3(0, 1, 0);
    const corner = (y: number): THREE.Vector3[] => [new THREE.Vector3(0, y, 0)];
    lookup.add({ normal, corners: corner(1) }, 9, 9);
    lookup.add({ normal, corners: corner(1) }, 4, 4);
    lookup.add({ normal, corners: corner(1 + 5e-6) }, 1, 1);
    lookup.add({ normal, corners: corner(2) }, 0, 0);
    lookup.add({ normal, corners: [new THREE.Vector3(Number.NaN, 1, 0)] }, 6, 6);
    expect(lookup.planeFirst(new THREE.Vector3(3, 1, 0), normal, (order) => order !== 6)).toBe(1);
    expect(lookup.planeFirst(new THREE.Vector3(3, 1, 0), normal, (order) => order >= 4)).toBe(4);
    expect(lookup.planeFirst(new THREE.Vector3(1e300, 1, 0), normal, () => true)).toBeNull();
  });

  it('reads lines and lists without new vectors, the same as before', () => {
    const [point, start, direction] = [
      new THREE.Vector3(1, 2, 3),
      new THREE.Vector3(0.5, 0, 0),
      new THREE.Vector3(1, 0, 0),
    ];
    const offset = point.clone().sub(start);
    const away = offset
      .clone()
      .sub(direction.clone().multiplyScalar(offset.dot(direction)))
      .length();
    expect(solidScriptLookupLineAway(point, start, direction)).toBe(away);
    const [a, b] = [[1], [2]];
    expect(solidScriptLookupListsSame([a, b], [a, b])).toBe(true);
    expect(solidScriptLookupListsSame([a, b], [b, a])).toBe(false);
  });

  it('gives the same vertex, edge and face for repeated reads and after a move', () => {
    expect(
      printed([
        ...MESH,
        line('select_vertices', { into: 'A' }),
        line('select_vertices', { into: 'B' }),
        line('select_edges', { into: 'E' }),
        line('select_edges', { into: 'F' }),
        line('select_faces', { into: 'G' }),
        line('move_by', { by: '0, 2, 0' }),
        line('select_faces', { into: 'H' }),
        line('echo', {
          value:
            '[A.Count] [=[A.Last] == [B.Last]] [E.Count] [=[E.Last] == [F.Last]] [G.Count] [=[G.Last] == [H.Last]]',
        }),
      ]),
    ).toEqual(['98 Yes 48 Yes 16 Yes']);
  });

  it('deletes vertices, faces and edges by what each one is', () => {
    const left = (lines: SolidScriptLine[]): string[] =>
      printed([
        ...MESH,
        ...lines,
        line('select_objects'),
        line('select_faces', { which: 'All', into: 'L' }),
        line('select_edges', { into: 'E' }),
        line('select_vertices', { into: 'V' }),
        line('echo', { value: '[L.Count] [E.Count] [V.Count]' }),
      ]);
    const of = '[$Selected.Objects]';
    expect(left([])).toEqual(['96 48 98']);
    expect(left([line('delete_vertices', { of, where: '[=[$Y] > 0.4 and [$X] > 0.6]' })])).toEqual(['86 51 93']);
    const faces = '[=[$Face.Normal.Y] > 0.5 and [$Face.Center.X] > 0.6]';
    expect(left([line('delete_faces', { of, where: faces })])).toEqual(['92 50 98']);
    const edges = '[=[$Edge.Center.Y] > 0.4 and [$Edge.Center.X] > 0.6]';
    expect(left([line('delete_edges', { of, where: edges })])).toEqual(['88 51 95']);
  });
});
