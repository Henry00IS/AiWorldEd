import { describe, it, expect } from 'vitest';
import { SolidBrushVisual } from '@/solid/model/solid_brush_visual.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import * as THREE from 'three';
import { SolidBrushFactory } from '@/solid/brush/solid_brush_factory.js';
import type { SolidBrush } from '@/solid/brush/solid_brush.js';
import {
  isSolidBrushCsgEligible,
  isSolidBrushMarkedNonConvex,
  markSolidBrushPreviewValidity,
  markSolidBrushConvexityState,
  SOLID_BRUSH_NON_CONVEX_USERDATA_KEY,
} from '@/edit/transform/brush_edit_convexity.js';

describe('brush_edit_convexity', () => {
  it('marks non-convex solides and clears the flag when convex again', () => {
    const mesh = SolidBrushVisual.createBoxPreview('Brush', 1, SolidOperation.Additive);
    markSolidBrushConvexityState(mesh, false);
    expect(isSolidBrushMarkedNonConvex(mesh)).toBe(true);
    expect(mesh.userData[SOLID_BRUSH_NON_CONVEX_USERDATA_KEY]).toBe(true);
    markSolidBrushConvexityState(mesh, true);
    expect(isSolidBrushMarkedNonConvex(mesh)).toBe(false);
    mesh.geometry.dispose();
  });

  it('keeps a convex brush with faces a fraction of a degree apart in CSG', () => {
    const brush = createWedgeWithSplitSide(0.5);
    expect(isSolidBrushCsgEligible(brush)).toBe(true);
    const mesh = SolidBrushVisual.createHullPreview('Brush', brush, SolidOperation.Additive);
    markSolidBrushPreviewValidity(mesh, brush);
    expect(isSolidBrushMarkedNonConvex(mesh)).toBe(false);
    mesh.geometry.dispose();
  });

  it('marks a brush whose flat side is split into two faces', () => {
    const brush = createWedgeWithSplitSide(0);
    expect(isSolidBrushCsgEligible(brush)).toBe(false);
    const mesh = SolidBrushVisual.createHullPreview('Brush', brush, SolidOperation.Additive);
    markSolidBrushPreviewValidity(mesh, brush);
    expect(isSolidBrushMarkedNonConvex(mesh)).toBe(true);
    mesh.geometry.dispose();
  });
});

/**
 * Builds a 1 m prism whose bottom side is two faces, the second bent upward by
 * an angle; zero leaves both faces on one plane.
 *
 * @param degrees Bend angle, in degrees.
 * @returns Prism brush.
 */
function createWedgeWithSplitSide(degrees: number): SolidBrush {
  const rise = 0.5 * Math.tan((degrees * Math.PI) / 180);
  const profile = [
    [0, 0],
    [0.5, 0],
    [1, rise],
    [1, 1],
    [0, 1],
  ];
  const front = profile.map(([x, y]) => new THREE.Vector3(x, y, 0.5));
  const back = profile.map(([x, y]) => new THREE.Vector3(x, y, -0.5));
  const sides = profile.map((_, index) => {
    const next = (index + 1) % profile.length;
    return [front[next]!, front[index]!, back[index]!, back[next]!];
  });
  const brush = SolidBrushFactory.createFromFaceLoops([front, [...back].reverse(), ...sides]);
  if (!brush) throw new Error('prism does not close');
  return brush;
}
