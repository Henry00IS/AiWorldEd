import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import * as THREE from 'three';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';

/**
 * Golden hashes of the compiled polygons for coplanar / touching /
 * tolerance-band brush arrangements. The hashes were recorded on the code
 * before the line-scene performance work (f5a0a628) and must not change: the
 * fragment arrangement, weld order and routing are byte-for-byte contracts. A
 * hash change means the compiled output changed and needs to be classified, not
 * re-recorded.
 */
interface Spec {
  readonly pos: [number, number, number];
  readonly size?: number;
  readonly op?: SolidOperation;
  readonly rotY?: number;
  readonly scale?: [number, number, number];
}

function compiledHash(specs: readonly Spec[]): string {
  const model = new SolidModel('Golden');
  for (const spec of specs) {
    const brush = model.addBoxBrush(spec.size ?? 1, spec.op ?? SolidOperation.Additive);
    brush.mesh!.position.set(...spec.pos);
    if (spec.rotY) brush.mesh!.rotation.y = spec.rotY;
    if (spec.scale) brush.mesh!.scale.set(...spec.scale);
    brush.mesh!.updateMatrixWorld(true);
    brush.pullTransformFromMesh();
  }
  model.markDirty();
  model.rebuild(true);
  const compiler = (model as unknown as { pipeline: { compiler: any } }).pipeline.compiler;
  const hash = createHash('sha1');
  let ordinal = 0;
  for (const id of compiler.getLastBrushOrder()) {
    hash.update(`B${ordinal++}`);
    for (const polygon of compiler.getCachedPolygons(id) ?? []) {
      hash.update(`${polygon.category}/${polygon.surfaceIndex}/${polygon.textureId}`);
      const coordinates: number[] = polygon.vertices.flatMap((v: THREE.Vector3) => [v.x, v.y, v.z]);
      hash.update(new Uint8Array(Float64Array.from(coordinates).buffer));
    }
  }
  return hash.digest('hex').slice(0, 16);
}

const SUB = SolidOperation.Subtractive;
const staircase = (count: number, dx: number, dy: number): Spec[] =>
  Array.from({ length: count }, (_, i) => ({ pos: [i * dx, i * dy, 0] as [number, number, number] }));
const reversed = (specs: Spec[]): Spec[] => [...specs].reverse();

const SCENES: Record<string, Spec[]> = {
  partialOverlapSameFacing: [{ pos: [0, 0, 0] }, { pos: [0.5, 0, 0] }],
  partialOverlapCornerOffset: [{ pos: [0, 0, 0] }, { pos: [0.5, 0.5, 0] }],
  identicalCubes: [{ pos: [0, 0, 0] }, { pos: [0, 0, 0] }],
  exactlyTouchingX: [{ pos: [0, 0, 0] }, { pos: [1, 0, 0] }],
  exactlyTouchingEdgeAndCorner: [{ pos: [0, 0, 0] }, { pos: [1, 1, 0] }, { pos: [1, 1, 1] }],
  coplanarAdditiveAndSubtractiveShareFace: [
    { pos: [0, 0, 0], size: 2 },
    { pos: [0.5, 0, 1], size: 1, op: SUB },
  ],
  coplanarSubtractiveFlushWithAdditive: [
    { pos: [0, 0, 0], size: 2 },
    { pos: [0.5, 0.25, 0.5], size: 1, op: SUB },
  ],
  coplanarFacingOppositeTouching: [{ pos: [0, 0, 0] }, { pos: [0.5, 0.5, 1] }],
  lShape: [{ pos: [0, 0, 0] }, { pos: [1, 0, 0] }, { pos: [0, 1, 0] }],
  tShape: [{ pos: [0, 0, 0] }, { pos: [1, 0, 0] }, { pos: [-1, 0, 0] }, { pos: [0, 1, 0] }],
  tShapeOverlapping: [{ pos: [0, 0, 0] }, { pos: [0.75, 0, 0] }, { pos: [-0.75, 0, 0] }, { pos: [0, 0.75, 0] }],
  bandInside: [{ pos: [0, 0, 0] }, { pos: [0.0004, 0, 0] }, { pos: [0, 0.0004, 0.0003] }],
  bandEdgeOfFatPlane: [{ pos: [0, 0, 0] }, { pos: [0.0006, 0, 0] }, { pos: [0.0006, 0.0006, 0] }],
  bandJustOutside: [{ pos: [0, 0, 0] }, { pos: [0.0012, 0, 0] }, { pos: [0.0012, 0.0012, 0] }],
  weldRangeOffsets: [{ pos: [0, 0, 0] }, { pos: [0.0005, 0, 0] }, { pos: [0.00072, 0, 0] }, { pos: [0.0102, 0, 0] }],
  mirroredX: [{ pos: [0, 0, 0] }, { pos: [0.5, 0, 0], scale: [-1, 1, 1] }, { pos: [0.5, 0.3, 0], scale: [-1, 1, 1] }],
  mirroredXYZ: [
    { pos: [0, 0, 0] },
    { pos: [0.3, 0.2, 0.1], scale: [-1, -1, -1] },
    { pos: [0.6, 0, 0], scale: [1, -1, 1] },
  ],
  rotatedQuarterTurn: [
    { pos: [0, 0, 0] },
    { pos: [0.5, 0, 0], rotY: Math.PI / 2 },
    { pos: [0.25, 0.25, 0], rotY: Math.PI },
  ],
  rotatedSmallAngle: [{ pos: [0, 0, 0] }, { pos: [0.3, 0, 0], rotY: 0.0004 }, { pos: [0.6, 0, 0], rotY: 0.01 }],
  staircaseLine12: staircase(12, 0.0102, -0.00072),
  staircaseLine12Reversed: reversed(staircase(12, 0.0102, -0.00072)),
  staircaseLine24Wide: staircase(24, 0.0102, -0.00072),
  gridOverlap3x3: Array.from({ length: 9 }, (_, i) => ({
    pos: [(i % 3) * 0.6, Math.floor(i / 3) * 0.6, 0] as [number, number, number],
  })),
  orderAB: [{ pos: [0, 0, 0] }, { pos: [0.4, 0.2, 0] }, { pos: [0.7, -0.1, 0] }],
  orderCBA: reversed([{ pos: [0, 0, 0] }, { pos: [0.4, 0.2, 0] }, { pos: [0.7, -0.1, 0] }]),
};

const GOLDEN: Record<string, string> = {
  partialOverlapSameFacing: '65ab1511069f3d4a',
  partialOverlapCornerOffset: 'e6eb14ae2e2a5dbe',
  identicalCubes: 'f9cf159a272ae543',
  exactlyTouchingX: 'a89bb580ca3a733b',
  exactlyTouchingEdgeAndCorner: 'd42df5167c7686e9',
  coplanarAdditiveAndSubtractiveShareFace: '3301d988b2f50561',
  coplanarSubtractiveFlushWithAdditive: '01f85ce53f6d6f27',
  coplanarFacingOppositeTouching: '0b0e919beeeaaf1f',
  lShape: 'bb9030413bfd3b4e',
  tShape: '59bc2bb814f24d9e',
  tShapeOverlapping: 'addfb9d3b2c4d1fb',
  bandInside: '784d494a49ab48e6',
  bandEdgeOfFatPlane: '8035db3ee613cc83',
  bandJustOutside: '74346374f567ceda',
  weldRangeOffsets: '57a7d1de791a1347',
  mirroredX: '67ac4b8727fd5be1',
  mirroredXYZ: 'c50dd8f417fc470c',
  rotatedQuarterTurn: 'bd6006ca58b3cbbe',
  rotatedSmallAngle: '53747dfcb0a83d77',
  staircaseLine12: 'cf3455e62fea1887',
  staircaseLine12Reversed: '616d2086ba5fe930',
  staircaseLine24Wide: 'df8c5bd4d0b14d5f',
  gridOverlap3x3: '3fa245f4edbaa837',
  orderAB: '7bdb48b99ae123d8',
  orderCBA: '04325a6290fe7a2a',
};

describe('coplanar arrangement golden hashes', () => {
  for (const [name, specs] of Object.entries(SCENES)) {
    it(`${name} compiles to the recorded polygons`, () => {
      const hash = compiledHash(specs);
      if (process.env['GOLDEN_PRINT']) appendFileSync(process.env['GOLDEN_PRINT'], `${name} ${hash}\n`);
      else expect(hash).toBe(GOLDEN[name]);
    });
  }

  it('is deterministic across repeated builds', () => {
    expect(compiledHash(SCENES['staircaseLine12']!)).toBe(compiledHash(SCENES['staircaseLine12']!));
  });
});
