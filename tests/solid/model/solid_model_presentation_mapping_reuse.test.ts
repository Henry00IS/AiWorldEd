import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { SolidModelPresentation } from '@/solid/model/solid_model_presentation.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { SurfaceUvMatrix } from '@/texture/uv_matrix/surface_uv_matrix.js';
import { composeBrushWorldFromLocal } from '@/solid/brush/solid_brush_uv_space.js';
import { getFaceTextureMapsLive } from '@/texture/uv/face_texture_storage.js';
import type { SolidSurfaceRegion } from '@/solid/algorithm/surface/surface_triangulator.js';
import type { FaceTextureMapping } from '@/texture/uv/face_texture_mapping.js';

/**
 * Serializes the fields of a mapping that drive result face maps.
 *
 * @param mapping Mapping to describe.
 * @returns Exact text form.
 */
function mappingText(mapping: FaceTextureMapping): string {
  const { u, v } = mapping.uv;
  return `${mapping.textureId}|${mapping.align}|${u.toArray().join(',')}|${v.toArray().join(',')}`;
}

/**
 * Gives every face of a brush its own texture and UV matrix.
 *
 * @param brush Brush to author.
 * @param seed Offset that separates brushes from each other.
 */
function authorDistinctFaces(brush: SolidBrushInstance, seed: number): void {
  for (let surfaceIndex = 0; surfaceIndex < brush.brush.planes.length; surfaceIndex++) {
    const scale = 0.25 * (surfaceIndex + 1) + seed;
    brush.setFaceSurface(surfaceIndex, {
      textureId: `tex/${seed}_${surfaceIndex}.png`,
      uv: new SurfaceUvMatrix(
        new THREE.Vector4(scale, 0, 0.1 * seed, 1),
        new THREE.Vector4(0, scale, 0.2 * surfaceIndex, 2),
      ),
    });
  }
}

/**
 * Builds a rotated, stretched, offset solid with two overlapping brushes.
 *
 * @returns The model and its compiled surface regions split to one triangle
 *   each.
 */
function buildSplitScene(): { model: SolidModel; regions: SolidSurfaceRegion[]; brushes: SolidBrushInstance[] } {
  const model = new SolidModel('mapping-reuse');
  const world = new THREE.Group();
  world.add(model.root);
  model.root.position.set(4, -1, 2);
  model.root.rotation.set(0.4, 0.9, -0.2);
  model.root.scale.set(1.5, 0.75, 2);
  const first = model.addBoxBrush(2, SolidOperation.Additive);
  const second = model.addBoxBrush(1, SolidOperation.Subtractive);
  second.position.set(0.5, 0.25, 0.1);
  second.pushTransformToMesh();
  authorDistinctFaces(first, 1);
  authorDistinctFaces(second, 2);
  world.updateMatrixWorld(true);
  model.markDirty();
  model.rebuild(true);
  const real = (
    model as unknown as { pipeline: { getLastSurfaceRegions(): SolidSurfaceRegion[] } }
  ).pipeline.getLastSurfaceRegions();
  const regions = real.flatMap((region) =>
    region.triangleIndices.map((triangle) => ({ ...region, triangleIndices: [triangle] })),
  );
  return { model, regions, brushes: [first, second] };
}

/**
 * Computes a region mapping without any reuse, straight from the brush.
 *
 * @param model Owning model.
 * @param region Region to resolve.
 * @returns Mapping text.
 */
function expectedMappingText(model: SolidModel, region: SolidSurfaceRegion): string {
  const brush = model.findBrush(region.brushId)!;
  const worldFromLocal = new THREE.Matrix4();
  composeBrushWorldFromLocal(brush, model.root, worldFromLocal, false);
  return mappingText(brush.getSurfaceWorldMapping(region.surfaceIndex, worldFromLocal.clone().invert()));
}

const presentation = new SolidModelPresentation();

/**
 * Applies the surface layout with one presentation shared by all passes, as the
 * model does, and returns the stored mapping of every region.
 *
 * @param model Owning model.
 * @param regions Regions to lay out.
 * @returns Stored mappings in region order.
 */
function applyLayout(model: SolidModel, regions: SolidSurfaceRegion[]): FaceTextureMapping[] {
  presentation.applySurfaceLayoutToResult(model.getResultMesh(), regions, (id) => model.findBrush(id), true);
  return getFaceTextureMapsLive(model.getResultMesh()).map((entry) => entry.mapping);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SolidModelPresentation surface mapping reuse', () => {
  it('gives every piece of a face the mapping a from-scratch conversion gives', () => {
    const { model, regions } = buildSplitScene();
    expect(regions.length).toBeGreaterThan(new Set(regions.map((r) => `${r.brushId}:${r.surfaceIndex}`)).size);
    const mappings = applyLayout(model, regions);
    expect(mappings).toHaveLength(regions.length);
    regions.forEach((region, index) => {
      expect(mappingText(mappings[index]!)).toBe(expectedMappingText(model, region));
    });
  });

  it('tells apart faces of one brush and equal face indices of different brushes', () => {
    const { model, regions } = buildSplitScene();
    const mappings = applyLayout(model, regions);
    const seen = new Map<string, string>();
    regions.forEach((region, index) => {
      const key = `${region.brushId}:${region.surfaceIndex}`;
      const text = mappingText(mappings[index]!);
      expect(seen.get(key) ?? text).toBe(text);
      seen.set(key, text);
    });
    expect(new Set(seen.values()).size).toBe(seen.size);
    const faceZeroMappings = [...seen.entries()].filter(([key]) => key.endsWith(':0'));
    expect(faceZeroMappings.length).toBeGreaterThan(1);
  });

  it('works a brush surface out once however many pieces it was cut into', () => {
    const { model, regions } = buildSplitScene();
    const spy = vi.spyOn(SolidBrushInstance.prototype, 'getSurfaceWorldMapping');
    applyLayout(model, regions);
    const distinctSurfaces = new Set(regions.map((r) => `${r.brushId}:${r.surfaceIndex}`)).size;
    expect(spy).toHaveBeenCalledTimes(distinctSurfaces);
    expect(regions.length).toBeGreaterThan(distinctSurfaces);
  });

  it('lets every piece own its mapping so editing one leaves the others alone', () => {
    const { model, regions } = buildSplitScene();
    const mappings = applyLayout(model, regions);
    expect(new Set(mappings).size).toBe(mappings.length);
    expect(new Set(mappings.map((m) => m.uv)).size).toBe(mappings.length);
    const siblings = regions
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r.brushId === regions[0]!.brushId && r.surfaceIndex === regions[0]!.surfaceIndex);
    expect(siblings.length).toBeGreaterThan(1);
    const before = mappingText(mappings[siblings[1]!.i]!);
    mappings[siblings[0]!.i]!.uv.u.x += 5;
    mappings[siblings[0]!.i]!.textureId = 'changed.png';
    expect(mappingText(mappings[siblings[1]!.i]!)).toBe(before);
  });

  it('does not carry a mapping over to the next layout pass', () => {
    const { model, regions, brushes } = buildSplitScene();
    applyLayout(model, regions);
    brushes[0]!.setFaceSurface(0, {
      textureId: 'edited.png',
      uv: new SurfaceUvMatrix(new THREE.Vector4(9, 0, 0, 1), new THREE.Vector4(0, 9, 0, 1)),
    });
    const second = applyLayout(model, regions);
    regions.forEach((region, index) => {
      expect(mappingText(second[index]!)).toBe(expectedMappingText(model, region));
    });
    const edited = regions.findIndex((r) => r.brushId === brushes[0]!.id && r.surfaceIndex === 0);
    expect(second[edited]!.textureId).toBe('edited.png');
  });

  it('follows a moved root and a mirrored brush like the from-scratch conversion', () => {
    const { model, regions, brushes } = buildSplitScene();
    brushes[1]!.scale.set(-1, 1, 1);
    brushes[1]!.pushTransformToMesh();
    model.root.rotation.set(-0.7, 0.1, 0.5);
    model.root.parent!.updateMatrixWorld(true);
    const mappings = applyLayout(model, regions);
    regions.forEach((region, index) => {
      expect(mappingText(mappings[index]!)).toBe(expectedMappingText(model, region));
    });
  });

  it('gives the same mappings when the pieces of a face are not next to each other', () => {
    const { model, regions } = buildSplitScene();
    const interleaved = [...regions.filter((_, i) => i % 2 === 0), ...regions.filter((_, i) => i % 2 === 1)];
    const mappings = applyLayout(model, interleaved);
    interleaved.forEach((region, index) => {
      expect(mappingText(mappings[index]!)).toBe(expectedMappingText(model, region));
    });
  });

  it('does not share across a change of brush or face between neighbouring regions', () => {
    const { model, regions } = buildSplitScene();
    const faceZeroPieces = regions.filter((r) => r.surfaceIndex === 0);
    const otherFacePiece = regions.find((r) => r.surfaceIndex === 1 && r.brushId === faceZeroPieces[0]!.brushId)!;
    const ordered = [faceZeroPieces[0]!, otherFacePiece, faceZeroPieces[faceZeroPieces.length - 1]!];
    const otherBrushPiece = faceZeroPieces[faceZeroPieces.length - 1]!;
    expect(otherBrushPiece.brushId).not.toBe(faceZeroPieces[0]!.brushId);
    ordered.splice(1, 1, otherBrushPiece, otherFacePiece);
    expect(new Set(faceZeroPieces.map((r) => r.brushId)).size).toBeGreaterThan(1);
    const mappings = applyLayout(model, ordered);
    ordered.forEach((region, index) => {
      expect(mappingText(mappings[index]!)).toBe(expectedMappingText(model, region));
    });
    expect(mappingText(mappings[0]!)).not.toBe(mappingText(mappings[1]!));
    expect(mappingText(mappings[1]!)).not.toBe(mappingText(mappings[2]!));
  });

  it('gives each piece of a missing brush its own region texture', () => {
    const { model, regions } = buildSplitScene();
    const orphans: SolidSurfaceRegion[] = [
      { brushId: 'gone', surfaceIndex: 0, textureId: 'a.png', triangleIndices: [0] },
      { brushId: 'gone', surfaceIndex: 0, textureId: 'b.png', triangleIndices: [1] },
    ];
    const mappings = applyLayout(model, [...orphans, ...regions.slice(2)]);
    expect(mappings[0]!.textureId).toBe('a.png');
    expect(mappings[1]!.textureId).toBe('b.png');
  });
});
