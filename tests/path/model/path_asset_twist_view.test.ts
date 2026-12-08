import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import type { PathAsset } from '@/path/model/path_asset.js';
import {
  PATH_ASSET_TWIST_COIL_REFINE,
  pathAssetTwistSize,
  pathAssetTwistView,
} from '@/path/model/path_asset_twist_view.js';
import { PATH_ASSET_TWIST_STEP_DEGREES } from '@/path/model/path_asset_script_twist.js';

/** A straight two metre path along X. */
const LINE: PathAsset = {
  points: [
    [0, 0, 0],
    [2, 0, 0],
  ],
  segments: [{ kind: 'Straight' }],
  closed: false,
};

/**
 * Returns a vector as rounded numbers.
 *
 * @param vector Vector.
 * @returns Numbers to 6 places.
 */
function rounded(vector: THREE.Vector3): number[] {
  return vector.toArray().map((value) => Math.round(value * 1e6) / 1e6 + 0);
}

describe('pathAssetTwistView', () => {
  it('points every up line straight up on a level path without twist, and draws no coil', () => {
    const view = pathAssetTwistView(LINE, 0.5);
    expect(view.ups.map((up) => rounded(up.to.clone().sub(up.from)))).toEqual([
      [0, 0.5, 0],
      [0, 0.5, 0],
    ]);
    expect(view.coils).toEqual([]);
    expect(rounded(view.ups[0]!.axis)).toEqual([1, 0, 0]);
  });

  it('turns an up line counter-clockwise about the way the path runs', () => {
    const view = pathAssetTwistView({ ...LINE, tilts: [90, -90] }, 1);
    expect(rounded(view.ups[0]!.to.clone().sub(view.ups[0]!.from))).toEqual([0, 0, 1]);
    expect(rounded(view.ups[1]!.to.clone().sub(view.ups[1]!.from))).toEqual([0, 0, -1]);
    expect(rounded(view.ups[1]!.plain)).toEqual([0, 1, 0]);
  });

  it('coils round a stretch that twists twice, one loop per turn, in small steps', () => {
    const view = pathAssetTwistView({ ...LINE, tilts: [0, 720] }, 0.5);
    const coil = view.coils[0]!.points;
    expect(view.coils).toHaveLength(1);
    expect(coil).toHaveLength((720 / PATH_ASSET_TWIST_STEP_DEGREES) * PATH_ASSET_TWIST_COIL_REFINE + 1);
    const side = (point: THREE.Vector3): number[] => rounded(point.clone().setX(0));
    expect(side(coil[0]!)).toEqual([0, 0.2, 0]);
    expect(side(coil[6 * PATH_ASSET_TWIST_COIL_REFINE]!)).toEqual([0, 0, 0.2]);
    expect(side(coil[24 * PATH_ASSET_TWIST_COIL_REFINE]!)).toEqual([0, 0.2, 0]);
    expect(side(coil.at(-1)!)).toEqual([0, 0.2, 0]);
    expect(coil.every((point) => Math.abs(point.clone().setX(0).length() - 0.2) < 1e-9)).toBe(true);
    expect(view.coils[0]!.turns).toBe(2);
    expect(view.coils[0]!.centres.map((centre) => rounded(centre.clone().setX(0)))).toEqual(coil.map(() => [0, 0, 0]));
  });

  it('draws coil points between the twist steps, turning evenly and moving on along the path', () => {
    const coil = pathAssetTwistView({ ...LINE, tilts: [0, 360] }, 0.5).coils[0]!;
    const sides = coil.points.map((point, index) => point.clone().sub(coil.centres[index]!));
    const steps = sides.slice(1).map((side, index) => side.angleTo(sides[index]!) * (180 / Math.PI));
    expect(steps).toHaveLength((360 / PATH_ASSET_TWIST_STEP_DEGREES) * PATH_ASSET_TWIST_COIL_REFINE);
    expect(steps.every((step) => step > 4 && step < 6)).toBe(true);
    expect(coil.centres.every((centre, index) => index === 0 || centre.x > coil.centres[index - 1]!.x)).toBe(true);
    expect(coil.points.every((point) => Number.isFinite(point.x + point.y + point.z))).toBe(true);
  });

  it('counts the turns of a coil with their direction', () => {
    const view = pathAssetTwistView({ ...LINE, tilts: [3600, 0] }, 1);
    expect(view.coils[0]!.turns).toBe(-10);
    expect(view.coils[0]!.points).toHaveLength(
      (3600 / PATH_ASSET_TWIST_STEP_DEGREES) * PATH_ASSET_TWIST_COIL_REFINE + 1,
    );
  });

  it('narrows the coil of a stretch shorter than the typical one, so its loops stay apart', () => {
    const path: PathAsset = {
      points: [
        [0, 0, 0],
        [4, 0, 0],
        [4.4, 0, 0],
        [8.4, 0, 0],
      ],
      segments: [{ kind: 'Straight' }, { kind: 'Straight' }, { kind: 'Straight' }],
      closed: false,
      tilts: [0, 360, 3960, 4320],
    };
    const view = pathAssetTwistView(path, pathAssetTwistSize(path));
    const width = (stretch: number): number => {
      const coil = view.coils.find((each) => each.stretch === stretch)!;
      return coil.points[0]!.distanceTo(coil.centres[0]!);
    };
    expect(width(0)).toBeCloseTo(0.4, 9);
    expect(width(1)).toBeCloseTo(0.04, 9);
    expect(
      pathAssetTwistView(path, 0).coils.every((coil) =>
        coil.points.every((point, index) => point.equals(coil.centres[index]!)),
      ),
    ).toBe(true);
  });

  it('draws a coil only where the twist changes', () => {
    const path: PathAsset = {
      points: [
        [0, 0, 0],
        [1, 0, 0],
        [2, 0, 0],
        [3, 0, 0],
      ],
      segments: [{ kind: 'Straight' }, { kind: 'Smooth' }, { kind: 'Straight' }],
      closed: false,
      tilts: [0, 45, 45, 45],
    };
    expect(pathAssetTwistView(path, 0.25).coils.map((coil) => coil.stretch)).toEqual([0]);
  });

  it('closes the coil of the stretch back to the first point of a closed path', () => {
    const loop: PathAsset = {
      points: [
        [0, 0, 0],
        [2, 0, 0],
        [2, 0, 2],
      ],
      segments: [{ kind: 'Straight' }, { kind: 'Straight' }, { kind: 'Straight' }],
      closed: true,
      tilts: [0, 0, 180],
    };
    const view = pathAssetTwistView(loop, 0.5);
    expect(view.ups).toHaveLength(3);
    const coil = view.coils.find((each) => each.stretch === 2)!;
    expect(rounded(coil.points.at(-1)!.clone().sub(view.ups[0]!.from))).toEqual([0, 0.2, 0]);
  });

  it('puts an up line on every point of a curved path, Arcs included', () => {
    const path: PathAsset = {
      ...LINE,
      points: [...LINE.points, [2, 0, 2]],
      segments: [
        { kind: 'Arc', degrees: 90, axis: [0, 1, 0] },
        { kind: 'Bezier', out: [0, 0, 0.5], in: [0, 0, -0.5] },
      ],
      tilts: [0, 30, 60],
    };
    const view = pathAssetTwistView(path, 0.3);
    expect(view.ups.map((up) => rounded(up.from))).toEqual([
      [0, 0, 0],
      [2, 0, 0],
      [2, 0, 2],
    ]);
    const all = [...view.ups.flatMap((up) => [up.from, up.to, up.axis]), ...view.coils.flatMap((coil) => coil.points)];
    expect(all.every((vector) => vector.toArray().every(Number.isFinite))).toBe(true);
  });

  it('draws nothing for a path whose points meet', () => {
    expect(
      pathAssetTwistView(
        {
          ...LINE,
          points: [
            [1, 1, 1],
            [1, 1, 1],
          ],
        },
        1,
      ),
    ).toEqual({ ups: [], coils: [] });
  });

  it('works a view out once per path and size', () => {
    const path = { ...LINE, tilts: [0, 90] };
    expect(pathAssetTwistView(path, 1)).toBe(pathAssetTwistView(path, 1));
    expect(pathAssetTwistView(path, 2)).not.toBe(pathAssetTwistView(path, 1));
  });
});

describe('pathAssetTwistSize', () => {
  it('is a quarter of the typical stretch, between 5 cm and 1 m', () => {
    expect(pathAssetTwistSize(LINE)).toBe(0.5);
    expect(
      pathAssetTwistSize({
        ...LINE,
        points: [
          [0, 0, 0],
          [0.01, 0, 0],
        ],
      }),
    ).toBe(0.05);
    expect(
      pathAssetTwistSize({
        ...LINE,
        points: [
          [0, 0, 0],
          [100, 0, 0],
        ],
      }),
    ).toBe(1);
  });
});
