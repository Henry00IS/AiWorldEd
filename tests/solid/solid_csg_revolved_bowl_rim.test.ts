import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SolidBrushFactory } from '@/solid/brush/solid_brush_factory.js';
import type { SolidBrush } from '@/solid/brush/solid_brush.js';
import { SolidBrushValidator } from '@/solid/brush/solid_brush_validator.js';
import { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidCsgCompiler } from '@/solid/algorithm/compile/solid_csg_compiler.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { isSolidBrushMarkedNonConvex } from '@/edit/transform/brush_edit_convexity.js';
import { solidCsgCoverageCheck } from './solid_csg_coverage_oracle.js';
import revolvedBowlRim from './fixtures/revolved_bowl_rim.json';

/** One brush of the revolved bowl fixture, in model space. */
interface RevolvedBowlBrush {
  name: string;
  vertices: number[];
  faces: number[][];
}

/**
 * Rim wedges with inner faces 0.07 and 0.81 degrees apart, which the strict
 * unique-normal check rejects although each wedge is convex.
 */
const REVOLVED_BOWL_RIM_WEDGES = ['Solid Script.BD2', 'Solid Script.928', 'Solid Script.774'];

/**
 * Side face of the fixture's edge wedge, on the cut between bowl sectors. With
 * the next sector left out it is exposed, and a 0.13 mm wide, 452 mm long
 * sliver of it between its nearly coplanar inner edges lies within the fat
 * plane band of the coplanar neighbour beside it: a known threshold limit, not
 * checked. In the whole bowl this face is hidden by the next sector.
 */
const REVOLVED_BOWL_SUB_BAND_SLIVER_FACE = 'Solid Script.928:1';

/** Coverage tolerance, in metres. */
const REVOLVED_BOWL_COVERAGE_TOLERANCE = 1e-4;

/**
 * Builds one fixture brush from its model-space vertices and face index loops.
 *
 * @param entry Fixture brush.
 * @returns Convex brush.
 */
function fixtureBrush(entry: RevolvedBowlBrush): SolidBrush {
  const points: THREE.Vector3[] = [];
  for (let index = 0; index + 2 < entry.vertices.length; index += 3) {
    points.push(new THREE.Vector3(entry.vertices[index], entry.vertices[index + 1], entry.vertices[index + 2]));
  }
  const brush = SolidBrushFactory.createFromFaceLoops(entry.faces.map((loop) => loop.map((at) => points[at]!)));
  if (!brush) throw new Error(`fixture brush ${entry.name} does not close`);
  return brush;
}

/**
 * Adds the fixture brushes to a model the way a scene load does, so each gets a
 * preview mesh and its CSG validity mark.
 *
 * @returns Model holding the fixture brushes.
 */
function loadRevolvedBowlRim(): SolidModel {
  const fixture = (revolvedBowlRim as { brushes: RevolvedBowlBrush[] }).brushes;
  const instances = fixture.map(
    (entry) => new SolidBrushInstance(entry.name, entry.name, fixtureBrush(entry), SolidOperation.Additive),
  );
  const model = new SolidModel('RevolvedBowlRim');
  model.addBrushInstancesBatch(instances, 2, false);
  return model;
}

describe('CSG of a revolved bowl whose rim wedges have nearly coplanar faces', () => {
  const model = loadRevolvedBowlRim();
  const brushes = model.getBrushes();

  it('keeps the convex rim wedges valid for CSG though strict validation rejects them', () => {
    for (const name of REVOLVED_BOWL_RIM_WEDGES) {
      const instance = brushes.find((brush) => brush.name === name)!;
      expect(SolidBrushValidator.validate(instance.brush).valid).toBe(false);
      expect(SolidBrushValidator.validateForCsg(instance.brush).valid).toBe(true);
      expect(isSolidBrushMarkedNonConvex(instance.mesh!)).toBe(false);
    }
  });

  it('covers every face of the rim wedges and their neighbours', () => {
    const named = brushes.map((brush) => ({ id: brush.id, name: brush.name, brush: brush.getModelSpaceBrush() }));
    const polygons = new SolidCsgCompiler().compile(brushes, { forceFull: true });
    const report = solidCsgCoverageCheck(named, polygons, REVOLVED_BOWL_COVERAGE_TOLERANCE);
    expect(report.missingFaces.filter((face) => face !== REVOLVED_BOWL_SUB_BAND_SLIVER_FACE)).toEqual([]);
    expect(report.extraPolygons).toBe(0);
  });
});
