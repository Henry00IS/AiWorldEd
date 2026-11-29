import { describe, expect, it } from 'vitest';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptDocumentListing } from '@/solid_script/document/solid_script_document_listing.js';
import { solidScriptGeometryFaces } from '@/solid_script/language/solid_script_geometry.js';
import { solidScriptFaceCornerUvs } from '@/solid_script/language/solid_script_uvs.js';
import { solidScriptShapeMeshes } from '@/solid_script/language/solid_script_mesh.js';
import type { SolidScriptShapeSolid } from '@/solid_script/language/solid_script_shape.js';
import { solidScriptUvPolicyOf } from '@/solid_script/language/solid_script_uv_policy.js';
import type { SolidScriptUseFacts } from '@/solid_script/language/solid_script_system.js';
import { solidScriptShapeTransform } from '@/solid_script/language/solid_script_reshape.js';
import * as THREE from 'three';
import { solidScriptUseSolidOf } from './solid_script_use_solid.js';

const END: SolidScriptLine = { command: 'end' };
const SELECT_BRUSHES: SolidScriptLine = { command: 'select_objects' };
const SELECT_ALL: SolidScriptLine = { command: 'select_faces', values: { which: 'All' } };
const SELECT_UP: SolidScriptLine = { command: 'select_faces', values: { which: 'Facing Up' } };
const EACH_FACE: SolidScriptLine = { command: 'for_each', values: { variable: 'Face', list: '[$Selected.Faces]' } };

/**
 * Runs script lines.
 *
 * @param lines Lines.
 * @returns Run result.
 */
function run(...lines: SolidScriptLine[]) {
  return solidScriptProgramRun(solidScriptDocumentCreate(lines));
}

/**
 * The first solid of a run, or stops the test when the run failed or built a
 * mesh.
 *
 * @param result Run result.
 * @returns Solid.
 */
function onlySolid(result: ReturnType<typeof run>): SolidScriptShapeSolid {
  expect(result.error?.message ?? null).toBeNull();
  expect(solidScriptShapeMeshes(result.shapes)).toHaveLength(0);
  const solid = result.shapes.find((shape): shape is SolidScriptShapeSolid => shape.kind === 'solid');
  if (!solid) throw new Error('Expected a solid');
  return solid;
}

/**
 * Rounds a UV component for comparison.
 *
 * @param value Number.
 * @returns Rounded value.
 */
function round(value: number): number {
  return Math.round(value * 1e4) / 1e4 + 0;
}

/**
 * Rounded corner UVs of every face of a solid.
 *
 * @param solid Solid.
 * @returns Islands.
 */
function cornerIslands(solid: SolidScriptShapeSolid): [number, number][][] {
  return solidScriptGeometryFaces([solid]).map((face) =>
    solidScriptFaceCornerUvs(face).map(([u, v]) => [round(u), round(v)]),
  );
}

describe('SolidScript UV commands', () => {
  it('keeps a brush as a brush after Project UVs, Unwrap, Pack Islands and Transform UVs', () => {
    expect(
      onlySolid(run({ command: 'cube' }, SELECT_BRUSHES, SELECT_ALL, { command: 'project_box_uvs' })).faceUvs,
    ).toHaveLength(6);
    expect(
      onlySolid(run({ command: 'cube' }, SELECT_BRUSHES, SELECT_ALL, { command: 'unwrap' })).faceUvs?.length,
    ).toBeGreaterThan(0);
    expect(
      onlySolid(
        run({ command: 'cube' }, SELECT_BRUSHES, SELECT_ALL, { command: 'unwrap' }, { command: 'pack_islands' }),
      ).faceUvs?.length,
    ).toBeGreaterThan(0);
    expect(
      onlySolid(
        run(
          { command: 'cube' },
          SELECT_BRUSHES,
          SELECT_ALL,
          { command: 'project_box_uvs' },
          { command: 'select_objects' },
          { command: 'transform_uvs', values: { offset: '0.5, 0, 0' } },
        ),
      ).faceUvs?.length,
    ).toBeGreaterThan(0);
  });

  it('keeps a mesh as a mesh after Project UVs, Unwrap, Pack Islands and Transform UVs', () => {
    const prefix: SolidScriptLine[] = [
      { command: 'mesh_from_solids' },
      { command: 'cube' },
      END,
      SELECT_BRUSHES,
      SELECT_ALL,
    ];
    for (const extra of [
      [{ command: 'project_box_uvs', values: { size: '0.5' } }],
      [{ command: 'unwrap' }],
      [{ command: 'unwrap' }, { command: 'pack_islands' }],
      [{ command: 'project_box_uvs' }, { command: 'transform_uvs', values: { offset: '0.25, 0, 0' } }],
    ] as SolidScriptLine[][]) {
      const result = run(...prefix, ...extra);
      expect(result.error?.message ?? null).toBeNull();
      expect(solidScriptShapeMeshes(result.shapes)).toHaveLength(1);
      expect(result.shapes.some((shape) => shape.kind === 'solid')).toBe(false);
    }
  });

  it('packs unwrapped islands into 0 to 1', () => {
    const uvs = cornerIslands(
      onlySolid(
        run({ command: 'cube' }, SELECT_BRUSHES, SELECT_ALL, { command: 'unwrap' }, { command: 'pack_islands' }),
      ),
    ).flat();
    expect(uvs.length).toBeGreaterThan(0);
    expect(uvs.every(([u, v]) => u >= -1e-4 && v >= -1e-4 && u <= 1 + 1e-4 && v <= 1 + 1e-4)).toBe(true);
  });

  it('packs islands inside the Bottom Left and Top Right corners', () => {
    const uvs = cornerIslands(
      onlySolid(
        run(
          { command: 'cube' },
          SELECT_BRUSHES,
          SELECT_ALL,
          { command: 'unwrap', values: { pack: 'No' } },
          { command: 'pack_islands', values: { from: '0.5, 0.25, 0', to: '1, 0.75, 0' } },
        ),
      ),
    ).flat();
    expect(uvs.every(([u, v]) => u >= 0.5 - 1e-4 && v >= 0.25 - 1e-4 && u <= 1 + 1e-4 && v <= 0.75 + 1e-4)).toBe(true);
    const reach = Math.max(Math.max(...uvs.map(([u]) => u)) - 0.5, Math.max(...uvs.map(([, v]) => v)) - 0.25);
    expect(reach).toBeCloseTo(0.5, 3);
  });

  it('turns tilted islands square by default, and keeps them tilted with Rotate No', () => {
    const tilted = (rotate: string) =>
      cornerIslands(
        onlySolid(
          run(
            { command: 'cube' },
            SELECT_BRUSHES,
            SELECT_UP,
            { command: 'project_box_uvs' },
            { command: 'transform_uvs', values: { rotate: '45' } },
            { command: 'pack_islands', values: rotate === '' ? {} : { rotate } },
          ),
        ),
      )
        .flat()
        .every(([u, v]) => [u, v].every((value) => Math.abs(value) < 1e-3 || Math.abs(value - 1) < 1e-3));
    expect(tilted('')).toBe(true);
    expect(tilted('No')).toBe(false);
  });

  it('offsets UVs with Transform UVs', () => {
    const before = cornerIslands(
      onlySolid(run({ command: 'cube' }, SELECT_BRUSHES, SELECT_ALL, { command: 'project_box_uvs' })),
    ).flat();
    const after = cornerIslands(
      onlySolid(
        run(
          { command: 'cube' },
          SELECT_BRUSHES,
          SELECT_ALL,
          { command: 'project_box_uvs' },
          { command: 'select_objects' },
          { command: 'transform_uvs', values: { offset: '0.5, 0, 0', pivot: 'Origin' } },
        ),
      ),
    ).flat();
    expect(after).toEqual(before.map(([u, v]) => [round(u + 0.5), v]));
  });

  it('carries stored UVs when a transform is applied to an already projected brush', () => {
    const projected = onlySolid(
      run({ command: 'cube', values: { size: '2, 1, 3' } }, SELECT_BRUSHES, SELECT_ALL, {
        command: 'project_planar_uvs',
        values: { from: 'Overhead', size: '1' },
      }),
    );
    const carried = solidScriptShapeTransform(projected, new THREE.Matrix4().makeRotationY(Math.PI / 2));
    if (carried.kind !== 'solid') throw new Error('Expected a solid');
    const reprojected = onlySolid(
      run(
        { command: 'transform', values: { rotate: '0, 90, 0' } },
        { command: 'cube', values: { size: '2, 1, 3' } },
        END,
        SELECT_BRUSHES,
        SELECT_ALL,
        { command: 'project_planar_uvs', values: { from: 'Overhead', size: '1' } },
      ),
    );
    expect(cornerIslands(carried)).not.toEqual(cornerIslands(reprojected));
  });

  it('projects Box, Planar, Cylinder and Sphere without turning a brush into a mesh', () => {
    const cases: readonly SolidScriptLine[] = [
      { command: 'project_box_uvs' },
      { command: 'project_planar_uvs', values: { from: 'Face' } },
      { command: 'project_planar_uvs', values: { from: 'Overhead' } },
      { command: 'project_cylinder_uvs', values: { axis: '0, 1, 0' } },
      { command: 'project_sphere_uvs', values: { axis: '0, 1, 0' } },
    ];
    for (const line of cases) {
      const solid = onlySolid(run({ command: 'cube' }, SELECT_BRUSHES, SELECT_ALL, line));
      expect(solid.faceUvs?.length, JSON.stringify(line)).toBe(6);
    }
  });

  it('reads and sets Face.UVs on a brush face, and stops when the mapping is not planar', () => {
    const written = onlySolid(
      run(
        { command: 'cube' },
        SELECT_BRUSHES,
        SELECT_UP,
        EACH_FACE,
        {
          command: 'variable',
          values: { name: 'Face.UVs', value: '[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]' },
        },
        END,
      ),
    );
    const face = solidScriptGeometryFaces([written]).find((entry) => entry.normal.y > 0.9);
    if (!face) throw new Error('Expected the top face');
    expect(solidScriptFaceCornerUvs(face).map(([u, v]) => [round(u), round(v)])).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
    const refused = run(
      { command: 'cube' },
      SELECT_BRUSHES,
      SELECT_UP,
      EACH_FACE,
      {
        command: 'variable',
        values: { name: 'Face.UVs', value: '[0, 0, 0], [1, 0, 0], [1, 1, 0], [0.5, 0.5, 0]' },
      },
      END,
    );
    expect(refused.error?.message).toMatch(/do not lie on a plane/);
    expect(solidScriptShapeMeshes(refused.shapes)).toHaveLength(0);
  });

  it('sets Face.UVs on a mesh face even when the coordinates are not planar', () => {
    const result = run(
      { command: 'mesh_from_solids' },
      { command: 'cube' },
      END,
      SELECT_BRUSHES,
      SELECT_UP,
      EACH_FACE,
      {
        command: 'variable',
        values: { name: 'Face.UVs', value: '[0, 0, 0], [1, 0, 0], [1, 1, 0], [0.5, 0.5, 0]' },
      },
      END,
    );
    expect(result.error?.message ?? null).toBeNull();
    const [mesh] = solidScriptShapeMeshes(result.shapes);
    if (!mesh) throw new Error('Expected a mesh');
    expect(mesh.uvs.some((face) => face?.some(([u, v]) => u === 0.5 && v === 0.5))).toBe(true);
  });

  it('stores Readable Text and Textures on any brush, and Offset tiles on a received brush', () => {
    const solid = onlySolid(
      run({ command: 'cube' }, SELECT_BRUSHES, SELECT_ALL, {
        command: 'transform_uvs',
        values: { offset: '0, 0, 0', readable: 'Yes', textures: 'World Aligned' },
      }),
    );
    expect(solidScriptUvPolicyOf(solid)).toMatchObject({ readable: true, textures: 'world' });
    const box = (size: number): [number, number, number][] => {
      const corners: [number, number, number][] = [];
      for (const x of [-1, 1])
        for (const y of [-1, 1])
          for (const z of [-1, 1]) corners.push([(x * size) / 2, (y * size) / 2, (z * size) / 2]);
      return corners;
    };
    const use: SolidScriptUseFacts = { usage: 'Modifier', solids: [solidScriptUseSolidOf(box(2))], faces: 6 };
    const received = solidScriptProgramRun(
      solidScriptDocumentCreate([
        { command: 'input_objects' },
        SELECT_BRUSHES,
        SELECT_ALL,
        { command: 'transform_uvs', values: { offset: '2, -1, 0', readable: 'Yes', textures: 'World Aligned' } },
      ]),
      { use },
    );
    expect(received.error?.message ?? null).toBeNull();
    const pass = received.shapes.find((shape): shape is SolidScriptShapeSolid => shape.kind === 'solid');
    if (!pass) throw new Error('Expected the received brush');
    expect(solidScriptUvPolicyOf(pass)).toEqual({
      textures: 'world',
      readable: true,
      shiftU: 2,
      shiftV: -1,
    });
    const direct = solidScriptProgramRun(
      solidScriptDocumentCreate([
        { command: 'input_objects' },
        SELECT_BRUSHES,
        SELECT_ALL,
        { command: 'transform_uvs', values: { textures: 'World Aligned' } },
      ]),
      { use },
    );
    expect(direct.error?.message ?? null).toBeNull();
    const fromInput = direct.shapes.find((shape): shape is SolidScriptShapeSolid => shape.kind === 'solid');
    if (!fromInput) throw new Error('Expected the Input Objects solid');
    expect(solidScriptUvPolicyOf(fromInput)).toEqual({ textures: 'world', readable: true, shiftU: 0, shiftV: 0 });
  });

  it('keeps lettering readable when a mirrored copy would reverse U', () => {
    const plain = onlySolid(
      run(
        { command: 'cube' },
        SELECT_BRUSHES,
        SELECT_ALL,
        { command: 'project_planar_uvs', values: { from: 'Overhead', size: '1' } },
        { command: 'mirror', values: { v: '1, 0, 0' } },
      ),
    );
    const readable = onlySolid(
      run(
        { command: 'cube' },
        SELECT_BRUSHES,
        SELECT_ALL,
        { command: 'project_planar_uvs', values: { from: 'Overhead', size: '1' } },
        { command: 'transform_uvs', values: { readable: 'Yes' } },
        { command: 'mirror', values: { v: '1, 0, 0' } },
      ),
    );
    const tops = (solid: SolidScriptShapeSolid) =>
      solidScriptGeometryFaces([solid])
        .filter((face) => face.normal.y > 0.9)
        .flatMap((face) => solidScriptFaceCornerUvs(face).map(([u]) => round(u)));
    const plainU = tops(plain);
    const readableU = tops(readable);
    expect(readableU).not.toEqual(plainU);
    expect(Math.min(...readableU) + Math.max(...readableU)).toBeCloseTo(Math.min(...plainU) + Math.max(...plainU), 4);
  });

  it('writes Transform UVs Readable Text and a changed Textures in plain words', () => {
    expect(
      solidScriptDocumentListing(
        solidScriptDocumentCreate([
          {
            command: 'transform_uvs',
            values: { offset: '1, 0, 0', readable: 'Yes', textures: 'World Aligned' },
          },
        ]),
      ),
    ).toEqual(["Transform UVs Offset '1, 0, 0' (Readable Text, Textures 'World Aligned')"]);
  });
  expect(
    solidScriptDocumentListing(
      solidScriptDocumentCreate([{ command: 'transform_uvs', values: { offset: '1, 0, 0', readable: 'Yes' } }]),
    ),
  ).toEqual(["Transform UVs Offset '1, 0, 0' (Readable Text)"]);
});

/**
 * Texture policy of the received brush after Input Objects writes it Into
 * [Copy], Transform UVs sets Textures, and the lines given run on it.
 *
 * @param textures Transform UVs Textures.
 * @param lines Lines run on [Copy] before it is output.
 * @returns Policy of the output brush.
 */
function receivedPolicy(textures: string, ...lines: SolidScriptLine[]) {
  const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z] as const)));
  const use: SolidScriptUseFacts = { usage: 'Modifier', solids: [solidScriptUseSolidOf(corners)], faces: 6 };
  const result = solidScriptProgramRun(
    solidScriptDocumentCreate([
      { command: 'input_objects', values: { into: 'Copy' } },
      { command: 'transform_uvs', values: { textures, of: '[Copy]' } },
      ...lines,
      { command: 'output', values: { of: '[Copy]' } },
    ]),
    { use },
  );
  return solidScriptUvPolicyOf(onlySolid(result));
}

/**
 * A Transform UVs line on [Copy].
 *
 * @param values Fields besides Of.
 * @returns Line.
 */
function transformCopy(values: Record<string, string>): SolidScriptLine {
  return { command: 'transform_uvs', values: { ...values, of: '[Copy]' } };
}

describe('SolidScript Transform UVs with Textures or Readable Text left off', () => {
  it('keeps a World Aligned brush World Aligned and still adds the Offset', () => {
    expect(receivedPolicy('World Aligned', transformCopy({ offset: '1, -0.5, 0' }))).toEqual({
      textures: 'world',
      readable: true,
      shiftU: 1,
      shiftV: -0.5,
    });
  });

  it('keeps the Readable Text that Input Objects or an earlier line set', () => {
    expect(receivedPolicy('Move With Shape', transformCopy({ offset: '1, 0, 0' })).readable).toBe(true);
    const earlier = receivedPolicy(
      'Move With Shape',
      transformCopy({ readable: 'No' }),
      transformCopy({ offset: '2, 0, 0' }),
    );
    expect(earlier).toMatchObject({ readable: false, shiftU: 2 });
    const built = onlySolid(
      run(
        { command: 'cube' },
        SELECT_BRUSHES,
        SELECT_ALL,
        {
          command: 'transform_uvs',
          values: { readable: 'Yes' },
        },
        { command: 'transform_uvs', values: { rotate: '90' } },
      ),
    );
    expect(solidScriptUvPolicyOf(built).readable).toBe(true);
  });

  it('still lets typed values override what the brush has', () => {
    expect(receivedPolicy('World Aligned', transformCopy({ textures: 'Move With Shape' })).textures).toBe('copied');
    expect(receivedPolicy('Move With Shape', transformCopy({ textures: 'World Aligned' })).textures).toBe('world');
    expect(receivedPolicy('Move With Shape', transformCopy({ readable: 'No' })).readable).toBe(false);
    expect(
      receivedPolicy('Move With Shape', transformCopy({ readable: 'No' }), transformCopy({ readable: 'Yes' })).readable,
    ).toBe(true);
  });

  it('lists Textures and Readable Text only when they are typed', () => {
    const listing = (values: Record<string, string>) =>
      solidScriptDocumentListing(solidScriptDocumentCreate([{ command: 'transform_uvs', values }]));
    expect(listing({ scale: '2, 2, 2' })).toEqual(["Transform UVs Scale '2, 2, 2'"]);
    expect(listing({ readable: 'No' })).toEqual(['Transform UVs (Readable Text No)']);
    expect(listing({ readable: 'Yes', textures: 'Move With Shape' })).toEqual([
      "Transform UVs (Readable Text, Textures 'Move With Shape')",
    ]);
  });
});

describe('Project Box UVs Space, default Global', () => {
  /**
   * Projects Box UVs onto a cube built 4 metres along X, so Local and Global
   * origins differ.
   *
   * @param space Space field, or omitted for empty.
   * @returns Corner UVs.
   */
  function movedBox(space?: string): [number, number][][] {
    const values: Record<string, string> = space === undefined ? {} : { space };
    return cornerIslands(
      onlySolid(
        run(
          { command: 'transform', values: { move: '4, 0, 0' } },
          { command: 'cube', values: { size: '2, 2, 2' } },
          END,
          SELECT_BRUSHES,
          SELECT_ALL,
          { command: 'project_box_uvs', values },
        ),
      ),
    );
  }

  it('treats an empty Space as Global, the same as World, the old name', () => {
    const empty = movedBox();
    expect(empty).toEqual(movedBox('Global'));
    expect(empty).toEqual(movedBox('World'));
    expect(empty).toEqual(movedBox('global'));
  });

  it('still follows the object when Space is Local', () => {
    const local = movedBox('Local');
    expect(local).not.toEqual(movedBox());
    expect(local).toEqual(movedBox('local'));
  });

  it('stops when Space is not Global or Local', () => {
    const result = run({ command: 'cube' }, SELECT_BRUSHES, SELECT_ALL, {
      command: 'project_box_uvs',
      values: { space: 'Camera' },
    });
    expect(result.error?.message).toMatch(/Space must be Global or Local, not Camera/);
  });
});
