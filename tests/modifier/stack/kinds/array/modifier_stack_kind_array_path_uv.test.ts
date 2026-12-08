import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SceneSerializer } from '@/io/scene/scene_serializer.js';
import { SceneDeserializer } from '@/io/scene/scene_deserializer.js';
import { SolidModelRegistry } from '@/solid/model/solid_model_registry.js';
import { modifierStackKindFind } from '@/modifier/stack/modifier_stack_catalog.js';
import { modifierStackEntryCreate } from '@/modifier/stack/modifier_stack_settings.js';
import { modifierStackOwnerIs } from '@/modifier/stack/owner/modifier_stack_owner.js';
import { modifierStackParametersStackRead } from '@/modifier/stack/modifier_stack_parameters_commit.js';
import { MODIFIER_STACK_SOLID_SCRIPT_MODIFIER_KIND } from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';
import { SOLID_SCRIPT_EXAMPLES } from '@/solid_script/examples/solid_script_examples.js';
import { MODIFIER_STACK_ARRAY_PATH_KIND } from '@/modifier/stack/kinds/array/modifier_stack_kind_array_path.js';
import { MODIFIER_STACK_KIND_SHEAR } from '@/modifier/stack/kinds/shear/modifier_stack_kind_shear.js';
import { SOLID_TRIANGLE_SOURCES_USERDATA_KEY } from '@/solid/model/solid_model_keys.js';
import { getFaceTextureMaps } from '@/texture/uv/face_texture_storage.js';
import type { SurfaceUvMatrix } from '@/texture/uv_matrix/surface_uv_matrix.js';
import { pathAssetEncode, type PathAsset } from '@/path/model/path_asset.js';
import {
  modifierPortScene,
  type ModifierPortScene,
} from '../generator/solid_script/solid_script_modifier_port_harness.js';
import { modifierPortScriptParameters } from '../generator/solid_script/solid_script_modifier_port_harness.js';
import { pathArrayCase, pathArrayPath } from '../generator/solid_script/solid_script_modifier_port_path_array_cases.js';

/** A texture look, one entry per face: the texture coordinates at its corners. */
type FaceLooks = string[][];

/**
 * Rounds a texture coordinate pair into text, so equal looks compare equal.
 *
 * @param u U coordinate.
 * @param v V coordinate.
 * @returns Text.
 */
function pair(u: number, v: number): string {
  return `${(Math.round(u * 1e3) / 1e3 + 0).toFixed(3)},${(Math.round(v * 1e3) / 1e3 + 0).toFixed(3)}`;
}

/**
 * Gives every face of the test brush its own offset, stretch and texture, so no
 * move or turn can keep the look by accident.
 *
 * @param scene Scene.
 * @returns What the brush looks like before any modifier moves it.
 */
function styled(scene: ModifierPortScene): FaceLooks {
  const brush = scene.model.getBrushes()[0];
  if (!brush) throw new Error('no brush');
  const surfaces = brush.brush.faces.map((_, index) => {
    const surface = brush.getFaceSurface(index);
    surface.uv.u.w += 0.37 * (index + 1);
    surface.uv.v.w -= 0.21 * index;
    surface.uv.u.multiplyScalar(1.3);
    return surface;
  });
  brush.restoreFaceSurfaces(brush.serializeDefaultSurface(), surfaces);
  return brush.brush.faces.map((face, index) => {
    const surface = brush.getFaceSurface(index);
    return brush.brush
      .getFaceVertexIndices(face)
      .map((vertex) => surface.uv.project(brush.brush.vertices[vertex] as THREE.Vector3))
      .map((uv) => pair(uv.u, uv.v))
      .sort();
  });
}

/**
 * Texture coordinates at the corners of one triangle of the result: the ones
 * the viewport draws from the mesh, or the ones its face map gives.
 *
 * @param mesh Result mesh.
 * @param triangle Triangle index.
 * @param map Face map of the triangle, or null for the drawn coordinates.
 * @returns Rounded coordinate texts.
 */
function triangleUvs(mesh: THREE.Mesh, triangle: number, map: SurfaceUvMatrix | null): string[] {
  const position = mesh.geometry.getAttribute('position');
  const drawn = mesh.geometry.getAttribute('uv');
  const index = mesh.geometry.index;
  return [0, 1, 2].map((corner) => {
    const vertex = index ? index.getX(triangle * 3 + corner) : triangle * 3 + corner;
    if (!map) return pair(drawn.getX(vertex), drawn.getY(vertex));
    const projected = map.project(new THREE.Vector3().fromBufferAttribute(position, vertex));
    return pair(projected.u, projected.v);
  });
}

/**
 * Builds the solid as the editor does and reads the texture coordinates the
 * result gets at the corners of every face, for the original and each copy.
 *
 * @param scene Scene.
 * @param drawn True for the coordinates the viewport draws, false for the face
 *   maps.
 * @returns Looks by object: "original", or the copy's id.
 */
function resultLooks(scene: ModifierPortScene, drawn: boolean): Map<string, FaceLooks> {
  scene.world.updateMatrixWorld(true);
  scene.model.syncBrushesFromScene();
  scene.model.markDirty();
  scene.model.rebuild(true);
  const mesh = scene.model.getResultMesh();
  const sources = mesh.userData[SOLID_TRIANGLE_SOURCES_USERDATA_KEY] as { surfaceIndex: number; derivedId?: string }[];
  const found = new Map<string, Set<string>[]>();
  for (const map of getFaceTextureMaps(mesh)) {
    for (const triangle of map.triangleIndices) {
      const source = sources[triangle];
      if (!source) continue;
      const faces = found.get(source.derivedId ?? 'original') ?? [];
      const set = faces[source.surfaceIndex] ?? new Set<string>();
      for (const text of triangleUvs(mesh, triangle, drawn ? null : map.mapping.uv)) set.add(text);
      faces[source.surfaceIndex] = set;
      found.set(source.derivedId ?? 'original', faces);
    }
  }
  return new Map([...found].map(([id, faces]) => [id, faces.map((set) => [...set].sort())]));
}

/**
 * Expects every object of a result to look like the brush, as drawn and in its
 * face maps.
 *
 * @param scene Scene, not yet built.
 * @param before What the brush looks like.
 * @param count Objects expected.
 * @param name Case.
 */
function expectResultLooks(scene: ModifierPortScene, before: FaceLooks, count: number, name: string): void {
  for (const drawn of [true, false]) {
    const looks = resultLooks(scene, drawn);
    expect(looks.size, name).toBe(count);
    for (const [id, faces] of looks) expect(faces, `${name}: ${id} ${drawn ? 'drawn' : 'face map'}`).toEqual(before);
  }
}

/** A straight path along X, with the tilt at each end. */
const straight = (...tilts: number[]): PathAsset =>
  pathArrayPath(
    [
      [0, 0, 0],
      [8, 0, 0],
    ],
    { kind: 'Straight' },
    false,
    tilts,
  );

/** A closed square, twisted. */
const square: PathAsset = pathArrayPath(
  [
    [0, 0, 0],
    [8, 0, 0],
    [8, 0, -8],
    [0, 0, -8],
  ],
  { kind: 'Straight' },
  true,
  [0, 45, 90, 135],
);

/**
 * Expects the original and every copy to show the brush's own texture
 * coordinates at their corners.
 *
 * @param name Case.
 * @param parameters Path Array parameters.
 * @param count Copies expected in all.
 * @param turn Rotation of the owner in radians about Y.
 */
function expectLooksKept(name: string, parameters: Record<string, unknown>, count: number, turn = 0): void {
  const scene = modifierPortScene(MODIFIER_STACK_ARRAY_PATH_KIND, parameters);
  const source = scene.source;
  source.rotation.y = turn;
  scene.world.updateMatrixWorld(true);
  scene.model.syncBrushesFromScene();
  expectResultLooks(scene, styled(scene), count, name);
}

describe('Path Array keeps the textures with the original and every copy', () => {
  for (const align of [false, true]) {
    for (const [twist, tilts] of [
      ['untwisted', [0, 0]],
      ['twisted', [0, 150]],
    ] as const) {
      it(`Align ${align ? 'on' : 'off'}, ${twist} path`, () => {
        const inputs = { Path: pathAssetEncode(straight(...tilts)) };
        expectLooksKept(`${align} ${twist}`, { count: 2, align, inputs }, 2);
      });
    }
  }

  it('on a closed twisted path, with the whole set of copies around it', () => {
    const inputs = { Path: pathAssetEncode(square) };
    expectLooksKept('closed', { count: 4, align: true, inputs }, 4);
  });

  it('for a single copy, which Align still turns', () => {
    const inputs = { Path: pathAssetEncode(straight(30, 30)) };
    expectLooksKept('single', { count: 1, align: true, inputs }, 1);
  });

  it('when the owner is turned', () => {
    const inputs = { Path: pathAssetEncode(straight(0, 150)) };
    expectLooksKept('turned', { count: 2, align: true, inputs }, 2, 0.9);
  });

  it('from the path a new Path Array starts with', () => {
    expectLooksKept('new', { count: 2, align: true }, 2);
  });
});

describe('Path Array turns Align on by default', () => {
  it('for a new modifier and for stored settings that hold no Align, but not when Align is stored off', () => {
    const kind = modifierStackKindFind(MODIFIER_STACK_ARRAY_PATH_KIND);
    if (!kind) throw new Error('no Path Array');
    expect(modifierStackEntryCreate(MODIFIER_STACK_ARRAY_PATH_KIND, []).parameters['align']).toBe(true);
    expect(kind.normalizeParameters({})['align']).toBe(true);
    expect(kind.normalizeParameters({ count: 5 })['align']).toBe(true);
    expect(kind.normalizeParameters({ align: false, count: 5 })['align']).toBe(false);
    expect(kind.normalizeParameters({ align: true })['align']).toBe(true);
  });

  it('keeps Align off through a save and a load, and the example starts with Align Yes', () => {
    const scene = modifierPortScene(MODIFIER_STACK_ARRAY_PATH_KIND, { count: 3, align: false });
    const loaded = new THREE.Group();
    new SceneDeserializer().deserialize(new SceneSerializer().serialize(scene.world) as never, loaded);
    const [model] = [...SolidModelRegistry.collectUnder(loaded)];
    const owner = model?.getBrushes().find((brush) => modifierStackOwnerIs(brush.mesh as THREE.Object3D));
    const parameters = owner
      ? modifierStackParametersStackRead(owner.mesh as THREE.Object3D)?.modifiers[0]?.parameters
      : null;
    expect(parameters?.['align']).toBe(false);
    const align = SOLID_SCRIPT_EXAMPLES.find((example) => example.id === 'pathArray')?.lines.find(
      (line) => line.command === 'input' && line.values?.['name'] === 'Align',
    );
    expect(align?.values?.['default']).toBe('Yes');
  });
});

describe('Solid Script Array Along Path keeps the textures too', () => {
  it('for the original and the copies, Align on over a twisted path', () => {
    const text = pathAssetEncode(straight(0, 150));
    const test = pathArrayCase('uv', text, 2, true);
    const scene = modifierPortScene(
      MODIFIER_STACK_SOLID_SCRIPT_MODIFIER_KIND,
      modifierPortScriptParameters(MODIFIER_STACK_ARRAY_PATH_KIND, test.inputs),
    );
    expectResultLooks(scene, styled(scene), 2, 'script');
  });
});

describe('Other modifiers that reshape the original draw its textures with it', () => {
  it('Shear, with textures moving with the shape', () => {
    const scene = modifierPortScene(MODIFIER_STACK_KIND_SHEAR, { angle: 30, uv: 'Move With Shape' });
    expectResultLooks(scene, styled(scene), 1, 'shear');
  });
});
