import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SolidBrushFactory } from '@/solid/brush/solid_brush_factory.js';
import { SolidBrushVisual } from '@/solid/model/solid_brush_visual.js';
import { solidBrushLocalEdgePositions, solidBrushLocalEdgesBuild } from '@/solid/model/solid_brush_local_edges.js';

/**
 * Positions of a fresh outline of a geometry.
 *
 * @param geometry Geometry.
 * @returns Outline positions.
 */
function freshOutline(geometry: THREE.BufferGeometry): number[] {
  return Array.from(new THREE.EdgesGeometry(geometry, 1).getAttribute('position').array);
}

describe('solidBrushLocalEdgePositions', () => {
  it('reuses the outline built for the preview while the geometry is unchanged', () => {
    const geometry = SolidBrushVisual.buildHullGeometry(SolidBrushFactory.createCenteredBox(1, 2, 3));
    const built = solidBrushLocalEdgesBuild(geometry);
    const read = solidBrushLocalEdgePositions(geometry);
    expect(read.attribute).toBe(built.getAttribute('position'));
    expect(Array.from(read.attribute!.array)).toEqual(freshOutline(geometry));
  });

  it('builds a fresh outline after the preview positions change', () => {
    const geometry = SolidBrushVisual.buildHullGeometry(SolidBrushFactory.createCenteredBox(1, 1, 1));
    const built = solidBrushLocalEdgesBuild(geometry);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let index = 0; index < position.count; index++) position.setX(index, position.getX(index) * 2);
    position.needsUpdate = true;
    const read = solidBrushLocalEdgePositions(geometry);
    expect(read.attribute).not.toBe(built.getAttribute('position'));
    expect(Array.from(read.attribute!.array)).toEqual(freshOutline(geometry));
    read.dispose();
  });

  it('builds a fresh outline for a geometry it has not outlined', () => {
    const geometry = SolidBrushVisual.buildHullGeometry(SolidBrushFactory.createCenteredBox(2, 1, 1));
    const read = solidBrushLocalEdgePositions(geometry);
    expect(Array.from(read.attribute!.array)).toEqual(freshOutline(geometry));
    read.dispose();
  });
});
