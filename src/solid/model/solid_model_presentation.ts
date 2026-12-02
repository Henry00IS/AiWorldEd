import { modifierStackDerivedByRoot } from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import * as THREE from 'three';
import type { SolidBrushInstance } from './solid_brush_instance.js';
import type { SolidSurfaceRegion } from '@/solid/algorithm/surface/surface_triangulator.js';
import {
  FaceTextureMapping,
  createDefaultFaceTextureMapping,
  withTrsAccessors,
  withTrsAccessorsOwningUv,
} from '@/texture/uv/face_texture_mapping.js';
import { setFaceTextureMapsShared } from '@/texture/uv/face_texture_storage.js';
import { rebuildSolidResultMaterials } from '@/texture/material/builder_surface_material.js';
import { createContentMaterial } from '@/materials/factory_content_material.js';
import { ModifierBevelSurfaceOverlay } from '@/modifier/compile/modifier_bevel_surface_overlay.js';
import { DEFAULT_CHECKER_TEXTURE_ID } from '@/texture/library/texture_id.js';
import { Theme } from '@/theme.js';
import { SOLID_MODEL_RESULT_USERDATA_KEY } from './solid_model_keys.js';
import { composeBrushWorldFromLocal } from '@/solid/brush/solid_brush_uv_space.js';

/** Snapshot of one brush UV/default and per-face mappings. */
export type BrushUvSnapshot = {
  brushId: string;
  defaultMapping: FaceTextureMapping;
  faceMappings: (FaceTextureMapping | undefined)[];
};

/**
 * Presentation helpers for solid result meshes: materials, UV snapshots, and
 * result mesh creation. Public SolidModel methods remain the facade.
 */
export class SolidModelPresentation {
  private warm: { inv: Map<string, THREE.Matrix4>; resolved: Map<string, FaceTextureMapping[]> } | null = null;
  private readonly unclaimed = new Set<FaceTextureMapping>();
  private warming: {
    regions: readonly SolidSurfaceRegion[];
    next: number;
    resolveBrush: (id: string) => SolidBrushInstance | undefined;
  } | null = null;

  /**
   * Creates the empty result mesh that receives compiled solid geometry.
   *
   * @returns Result mesh child.
   */
  createResultMesh(): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
    const material = createContentMaterial(Theme.boxColor);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Result';
    mesh.userData[SOLID_MODEL_RESULT_USERDATA_KEY] = true;
    return mesh;
  }

  /**
   * Writes face maps and materials onto the result mesh. UVs are already baked
   * into brush mesh chunks; this never reprojects them. Face maps store
   * world-space UV matrices for the UV editor.
   *
   * @param resultMesh Compiled result mesh.
   * @param surfaceRegions Last assembled surface regions.
   * @param findBrush Lookup for authored face mappings.
   * @param _forceMaterials Reserved; solid results always preserve order.
   */
  applySurfaceLayoutToResult(
    resultMesh: THREE.Mesh,
    surfaceRegions: readonly SolidSurfaceRegion[],
    findBrush: (id: string) => SolidBrushInstance | undefined,
    _forceMaterials: boolean,
  ): void {
    void _forceMaterials;
    this.warmSurfaceMappingsStep(Infinity);
    const warm = this.warm;
    this.warm = null;
    const solidRoot = resultMesh.parent ?? resultMesh;
    const resolveBrush = (id: string) => findBrush(id) ?? modifierStackDerivedByRoot.get(solidRoot)?.get(id);
    const invWorldByBrush = this.buildInvWorldFromLocalCache(surfaceRegions, resolveBrush, solidRoot, warm?.inv);
    const textureRegions = this.buildTextureRegions(surfaceRegions, resolveBrush, invWorldByBrush, warm?.resolved);
    this.writeSharedFaceMaps(resultMesh, textureRegions);
    this.writeSolidResultMaterials(resultMesh, textureRegions);
    this.unclaimed.clear();
  }

  /**
   * Starts working out the surface mappings of the current regions ahead of the
   * next applySurfaceLayoutToResult, which then only copies them (brush poses
   * must not change in between). Lets a budgeted rebuild do the heavy part of
   * the surface layout before the result buffers change, so the new layout and
   * its materials still land in the same frame.
   *
   * @param resultMesh Compiled result mesh.
   * @param surfaceRegions Current surface regions.
   * @param findBrush Lookup for authored face mappings.
   */
  warmSurfaceMappings(
    resultMesh: THREE.Mesh,
    surfaceRegions: readonly SolidSurfaceRegion[],
    findBrush: (id: string) => SolidBrushInstance | undefined,
  ): void {
    const solidRoot = resultMesh.parent ?? resultMesh;
    const resolveBrush = (id: string) => findBrush(id) ?? modifierStackDerivedByRoot.get(solidRoot)?.get(id);
    const inv = this.buildInvWorldFromLocalCache(surfaceRegions, resolveBrush, solidRoot);
    this.warm = { inv, resolved: new Map() };
    this.unclaimed.clear();
    this.warming = { regions: surfaceRegions, next: 0, resolveBrush };
  }

  /**
   * Works out warmed mappings until the deadline.
   *
   * @param deadline Clock time to stop at (Infinity finishes).
   * @returns True once every region is worked out.
   */
  warmSurfaceMappingsStep(deadline: number): boolean {
    const warming = this.warming;
    const warm = this.warm;
    if (!warming || !warm) return true;
    const { regions, resolveBrush } = warming;
    while (warming.next < regions.length) {
      const region = regions[warming.next++];
      if (region) this.resolveRegionMappingOnce(region, resolveBrush, warm.inv, warm.resolved);
      if ((warming.next & 63) === 0 && performance.now() >= deadline) return warming.next >= regions.length;
    }
    this.warming = null;
    return true;
  }

  /** Forgets mappings warmed for a layout that will not be applied. */
  warmClear(): void {
    this.warm = null;
    this.warming = null;
    this.unclaimed.clear();
  }

  /**
   * Captures default and per-face UV mappings for every brush (smear
   * undo/redo).
   *
   * @param brushes Brushes to snapshot.
   * @returns Snapshot list keyed by brush id.
   */
  captureBrushUvSnapshots(brushes: readonly SolidBrushInstance[]): BrushUvSnapshot[] {
    return brushes.map((brush) => ({
      brushId: brush.id,
      defaultMapping: brush.serializeDefaultMapping(),
      faceMappings: brush.serializeFaceMappings(),
    }));
  }

  /**
   * Restores brush UV mappings from a smear undo/redo snapshot.
   *
   * @param snapshots Brush UV snapshots previously captured.
   * @param findBrush Lookup for brushes by id.
   */
  restoreBrushUvSnapshots(
    snapshots: readonly BrushUvSnapshot[],
    findBrush: (id: string) => SolidBrushInstance | undefined,
  ): void {
    for (const snapshot of snapshots) {
      const brush = findBrush(snapshot.brushId);
      if (!brush) continue;
      brush.restoreFaceMappings(snapshot.defaultMapping, snapshot.faceMappings);
    }
  }

  /**
   * Filters brush ids to those that successfully updated polygon textures.
   *
   * @param brushIds Candidate brush ids.
   * @param updatePolygonTextures Callback that updates one brush polygon cache.
   * @returns Brush ids that remeshed from cache.
   */
  collectRemeshedBrushIds(brushIds: readonly string[], updatePolygonTextures: (brushId: string) => boolean): string[] {
    const uniqueIds = Array.from(new Set(brushIds));
    const remeshed: string[] = [];
    for (const brushId of uniqueIds) {
      if (updatePolygonTextures(brushId)) remeshed.push(brushId);
    }
    return remeshed;
  }

  /**
   * Builds inv(rootWorld * brushLocal) once per brush for the surface layout
   * pass so local→world conversion does not refresh world matrices per face.
   *
   * @param surfaceRegions Assembled surface regions.
   * @param findBrush Brush lookup.
   * @param solidRoot Solid model root.
   * @param warm Matrices worked out ahead (extended in place).
   * @returns Map of brush id → inv world-from-local.
   */
  private buildInvWorldFromLocalCache(
    surfaceRegions: readonly SolidSurfaceRegion[],
    findBrush: (id: string) => SolidBrushInstance | undefined,
    solidRoot: THREE.Object3D,
    warm?: Map<string, THREE.Matrix4>,
  ): Map<string, THREE.Matrix4> {
    if (!warm) solidRoot.updateMatrixWorld(true);
    const cache = warm ?? new Map<string, THREE.Matrix4>();
    const worldFromLocal = new THREE.Matrix4();
    for (const region of surfaceRegions) {
      if (cache.has(region.brushId)) continue;
      const brush = findBrush(region.brushId);
      if (!brush) continue;
      composeBrushWorldFromLocal(brush, solidRoot, worldFromLocal, false);
      cache.set(region.brushId, worldFromLocal.clone().invert());
    }
    return cache;
  }

  /**
   * Builds texture region descriptors used for materials and face maps.
   *
   * @param surfaceRegions Last assembled surface regions.
   * @param findBrush Lookup for authored face mappings.
   * @param invWorldByBrush Per-brush inv(root*brushLocal) matrices.
   * @param warm Mappings worked out ahead, by brush and surface.
   * @returns Texture regions with resolved world-space mappings.
   */
  private buildTextureRegions(
    surfaceRegions: readonly SolidSurfaceRegion[],
    findBrush: (id: string) => SolidBrushInstance | undefined,
    invWorldByBrush: Map<string, THREE.Matrix4>,
    warm?: Map<string, FaceTextureMapping[]>,
  ): Array<{ triangleIndices: number[]; textureId: string; mapping: FaceTextureMapping }> {
    const resolved = warm ?? new Map<string, FaceTextureMapping[]>();
    return surfaceRegions.map((region) => {
      const mapping = this.resolveRegionMappingOnce(region, findBrush, invWorldByBrush, resolved);
      return {
        triangleIndices: region.triangleIndices,
        textureId: ModifierBevelSurfaceOverlay.presentedTextureId(
          region.brushId,
          region.textureId,
          mapping.textureId,
          region.textureOverride ?? '',
        ),
        mapping,
      };
    });
  }

  /**
   * Resolves a region mapping, working each brush surface out once per pass:
   * CSG splits one surface into several regions, and the later regions get a
   * copy of the first result (each region owns its mapping; a mapping worked
   * out ahead goes, uncopied, to the first region that asks). Regions of a
   * missing brush fall back to their own texture and are not shared.
   *
   * @param region Surface region with brush source identity.
   * @param findBrush Lookup for the owning brush.
   * @param invWorldByBrush Per-brush conversion matrices.
   * @param resolved Mappings worked out so far in this pass.
   * @returns World-space mapping for the result mesh.
   */
  private resolveRegionMappingOnce(
    region: { textureId: string; brushId: string; surfaceIndex: number },
    findBrush: (id: string) => SolidBrushInstance | undefined,
    invWorldByBrush: Map<string, THREE.Matrix4>,
    resolved: Map<string, FaceTextureMapping[]>,
  ): FaceTextureMapping {
    if (!invWorldByBrush.has(region.brushId)) return this.resolveRegionMapping(region, findBrush, invWorldByBrush);
    let surfaces = resolved.get(region.brushId);
    if (!surfaces) resolved.set(region.brushId, (surfaces = []));
    const known = surfaces[region.surfaceIndex];
    if (known && this.unclaimed.delete(known)) return known;
    if (known) return withTrsAccessorsOwningUv(known.textureId, known.uv.clone(), known.align);
    const mapping = this.resolveRegionMapping(region, findBrush, invWorldByBrush);
    surfaces[region.surfaceIndex] = mapping;
    if (this.warming) this.unclaimed.add(mapping);
    return mapping;
  }

  /**
   * Resolves one region mapping in world space for result face maps.
   *
   * @param region Surface region with brush source identity.
   * @param findBrush Lookup for the owning brush.
   * @param invWorldByBrush Per-brush conversion matrices.
   * @returns World-space mapping for the result mesh.
   */
  private resolveRegionMapping(
    region: { textureId: string; brushId: string; surfaceIndex: number },
    findBrush: (id: string) => SolidBrushInstance | undefined,
    invWorldByBrush: Map<string, THREE.Matrix4>,
  ): FaceTextureMapping {
    const brush = findBrush(region.brushId);
    if (!brush) {
      return createDefaultFaceTextureMapping(region.textureId || DEFAULT_CHECKER_TEXTURE_ID);
    }
    const invWorld = invWorldByBrush.get(region.brushId);
    if (!invWorld) return brush.getSurfaceMapping(region.surfaceIndex);
    return brush.getSurfaceWorldMapping(region.surfaceIndex, invWorld);
  }

  /**
   * Writes shared face texture maps onto the result mesh.
   *
   * @param resultMesh Compiled result mesh.
   * @param textureRegions Resolved texture regions.
   */
  private writeSharedFaceMaps(
    resultMesh: THREE.Mesh,
    textureRegions: Array<{ triangleIndices: number[]; mapping: FaceTextureMapping }>,
  ): void {
    setFaceTextureMapsShared(
      resultMesh,
      textureRegions.map((region) => ({
        triangleIndices: region.triangleIndices,
        mapping: withTrsAccessors(region.mapping),
      })),
    );
  }

  /**
   * Rebuilds multi-draw materials for solid result surfaces.
   *
   * @param resultMesh Compiled result mesh.
   * @param textureRegions Resolved texture regions.
   */
  private writeSolidResultMaterials(
    resultMesh: THREE.Mesh,
    textureRegions: Array<{ triangleIndices: number[]; textureId: string }>,
  ): void {
    rebuildSolidResultMaterials(
      resultMesh,
      textureRegions.map((region) => ({
        triangleIndices: region.triangleIndices,
        textureId: region.textureId,
      })),
    );
  }
}
