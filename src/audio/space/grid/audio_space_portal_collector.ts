import * as THREE from 'three';
import type { AudioSpaceGridLayout } from '@/audio/space/grid/audio_space_grid_layout.js';
import { gridCellsToArea, type AudioSpacePortal } from '@/audio/space/grid/audio_space_room_map.js';
import { AUDIO_SPACE_REGION_MAXIMUM, type AudioSpaceRegionUnion } from '@/audio/space/grid/audio_space_region_union.js';

/**
 * An opening whose cross-section is at least this share of the smaller room's
 * typical cross-section joins the two rooms (a row of pillars or a wide arch is
 * not a doorway).
 */
export const AUDIO_SPACE_PORTAL_WIDE_RATIO = 0.3;

/** Saddle cells collected between two regions. */
interface PortalTally {
  regionA: number;
  regionB: number;
  cells: number;
  sum: THREE.Vector3;
}

const scratchCenter = new THREE.Vector3();

/**
 * Collects the narrow saddle cells where two watershed regions meet, joins
 * regions whose openings are wide, and turns the rest into portals between
 * final rooms.
 */
export class AudioSpacePortalCollector {
  private readonly tallies = new Map<number, PortalTally>();

  /** Forgets every saddle. */
  reset(): void {
    this.tallies.clear();
  }

  /**
   * Records a saddle cell between two regions.
   *
   * @param regionA First region root.
   * @param regionB Second region root.
   * @param index Cell index.
   * @param layout Window layout.
   */
  record(regionA: number, regionB: number, index: number, layout: AudioSpaceGridLayout): void {
    const low = Math.min(regionA, regionB);
    const high = Math.max(regionA, regionB);
    const key = low * (AUDIO_SPACE_REGION_MAXIMUM + 1) + high;
    let tally = this.tallies.get(key);
    if (!tally) {
      tally = { regionA: low, regionB: high, cells: 0, sum: new THREE.Vector3() };
      this.tallies.set(key, tally);
    }
    tally.cells++;
    tally.sum.add(layout.readCellPoint(index, 0.5, 0.5, 0.5, scratchCenter));
  }

  /**
   * Joins the regions on both sides of every wide opening.
   *
   * @param union Region union with cell counts.
   */
  joinWideOpenings(union: AudioSpaceRegionUnion): void {
    for (const tally of this.tallies.values()) {
      const rootA = union.find(tally.regionA);
      const rootB = union.find(tally.regionB);
      if (rootA === rootB) {
        continue;
      }
      const crossSection = Math.pow(Math.min(union.getSize(rootA), union.getSize(rootB)), 2 / 3);
      if (tally.cells >= AUDIO_SPACE_PORTAL_WIDE_RATIO * crossSection) {
        union.join(rootA, rootB);
      }
    }
  }

  /**
   * Builds portals between final rooms, merging tallies that ended up between
   * the same two rooms.
   *
   * @param union Region union.
   * @param roomOfRoot Final room id per region root.
   * @returns Portals.
   */
  build(union: AudioSpaceRegionUnion, roomOfRoot: ReadonlyMap<number, number>): AudioSpacePortal[] {
    const merged = new Map<number, PortalTally>();
    for (const tally of this.tallies.values()) {
      const roomA = roomOfRoot.get(union.find(tally.regionA)) ?? 0;
      const roomB = roomOfRoot.get(union.find(tally.regionB)) ?? 0;
      if (roomA === 0 || roomB === 0 || roomA === roomB) {
        continue;
      }
      mergeTally(merged, Math.min(roomA, roomB), Math.max(roomA, roomB), tally);
    }
    return Array.from(merged.values(), (tally) => ({
      roomA: tally.regionA,
      roomB: tally.regionB,
      center: tally.sum.clone().multiplyScalar(1 / tally.cells),
      area: gridCellsToArea(tally.cells),
    }));
  }
}

/**
 * Adds a tally into the one for a room pair.
 *
 * @param merged Tallies per room pair.
 * @param roomA Lower room id.
 * @param roomB Higher room id.
 * @param tally Tally to add.
 */
function mergeTally(merged: Map<number, PortalTally>, roomA: number, roomB: number, tally: PortalTally): void {
  const key = roomA * (AUDIO_SPACE_REGION_MAXIMUM + 1) + roomB;
  const existing = merged.get(key);
  if (existing) {
    existing.cells += tally.cells;
    existing.sum.add(tally.sum);
    return;
  }
  merged.set(key, { regionA: roomA, regionB: roomB, cells: tally.cells, sum: tally.sum.clone() });
}
