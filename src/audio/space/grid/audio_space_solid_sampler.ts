import * as THREE from 'three';
import type { PreparedBrush } from '@/solid/algorithm/compile/solid_compile_types.js';
import type { SolidCsgTree } from '@/solid/algorithm/compile/solid_csg_tree.js';
import {
  collectSolidQueryBrushes,
  prepareSolidBrushForQuery,
  pruneSolidCsgTree,
  SolidPointQuery,
} from '@/solid/algorithm/query/solid_point_query.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import type { SolidModel } from '@/solid/model/solid_model.js';

/** One model narrowed to a region: the brushes overlapping it and a pruned tree. */
interface SolidRegionQuery {
  query: SolidPointQuery;
  tree: SolidCsgTree;
  relevant: Set<number>;
}

/** A model whose brushes are being prepared. */
interface SolidModelJob {
  model: SolidModel;
  instances: SolidBrushInstance[];
  prepared: PreparedBrush[];
}

/** A prepared brush kept while its fingerprint stays the same. */
interface PreparedCacheEntry {
  fingerprint: number | null;
  prepared: PreparedBrush;
}

/** Reads a brush's current fingerprint. */
export type AudioSpaceBrushFingerprint = (instance: SolidBrushInstance) => number | null;

const scratchModelBox = new THREE.Box3();
const scratchModelPoint = new THREE.Vector3();

/**
 * Answers "is this world point inside solid?" from the solid models' convex
 * brushes with plane tests. Snapshots are rebuilt a few brushes at a time,
 * reusing every unchanged prepared brush. A region is prepared first so each
 * test only evaluates the brushes overlapping it, and a region with no brushes
 * at all is reported as uniformly solid or open.
 */
export class AudioSpaceSolidSampler {
  private queries: SolidPointQuery[] = [];
  private jobs: SolidModelJob[] = [];
  private built: SolidPointQuery[] = [];
  private cache = new Map<SolidBrushInstance, PreparedCacheEntry>();
  private nextCache = new Map<SolidBrushInstance, PreparedCacheEntry>();
  private readonly regions: SolidRegionQuery[] = [];
  private uniformSolid: boolean | null = false;

  /**
   * Starts a new snapshot of the solid models; the old one answers until it is
   * ready.
   *
   * @param models Solid models in the world.
   */
  beginRebuild(models: readonly SolidModel[]): void {
    this.jobs = models.map((model) => ({
      model,
      instances: collectSolidQueryBrushes(model, { compiledBrushesOnly: true }),
      prepared: [],
    }));
    this.built = [];
    this.nextCache.clear();
    if (models.length === 0) {
      this.queries = [];
      this.cache.clear();
    }
  }

  /**
   * Tells whether the latest snapshot is complete.
   *
   * @returns True when no rebuild is pending.
   */
  isReady(): boolean {
    return this.jobs.length === 0;
  }

  /**
   * Prepares up to a number of brushes of the pending snapshot.
   *
   * @param limit Brushes to prepare.
   * @param fingerprintOf Current brush fingerprints, to reuse cached brushes.
   */
  prepareStep(limit: number, fingerprintOf: AudioSpaceBrushFingerprint): void {
    for (let used = 0; used < limit && this.jobs.length > 0; used++) {
      const job = this.jobs[0];
      if (!job) {
        return;
      }
      const instance = job.instances[job.prepared.length];
      if (instance) {
        job.prepared.push(this.prepareCached(instance, fingerprintOf(instance)));
      } else {
        this.finishJob(job);
      }
    }
  }

  /**
   * Tells whether any solid model is in the snapshot.
   *
   * @returns True with at least one model.
   */
  hasModels(): boolean {
    return this.queries.length > 0;
  }

  /**
   * Narrows every model to a world region.
   *
   * @param worldBox Region in world space.
   */
  beginRegion(worldBox: THREE.Box3): void {
    this.regions.length = 0;
    let solidEverywhere = false;
    for (const query of this.queries) {
      scratchModelBox.copy(worldBox).applyMatrix4(query.worldToModel);
      const relevant = query.collectRelevant(scratchModelBox, new Set<number>());
      if (relevant.size > 0) {
        this.regions.push({ query, tree: pruneSolidCsgTree(query.tree, relevant), relevant });
      } else if (query.invertedWorld) {
        solidEverywhere = true;
      }
    }
    this.uniformSolid = solidEverywhere ? true : this.regions.length === 0 ? false : null;
  }

  /**
   * Returns whether the whole prepared region has one answer.
   *
   * @returns True or false for a uniform region, null when points differ.
   */
  getUniformSolid(): boolean | null {
    return this.uniformSolid;
  }

  /**
   * Tests a world point inside the prepared region.
   *
   * @param worldPoint World point.
   * @returns True when any model is solid there.
   */
  isSolidAt(worldPoint: THREE.Vector3): boolean {
    if (this.uniformSolid !== null) {
      return this.uniformSolid;
    }
    for (const region of this.regions) {
      scratchModelPoint.copy(worldPoint).applyMatrix4(region.query.worldToModel);
      if (region.query.isSolidAt(scratchModelPoint, region.tree, region.relevant)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Returns a prepared brush, reusing the cached one while its fingerprint
   * matches.
   *
   * @param instance Brush instance.
   * @param fingerprint Current fingerprint, or null when unknown.
   * @returns Prepared brush.
   */
  private prepareCached(instance: SolidBrushInstance, fingerprint: number | null): PreparedBrush {
    const cached = this.cache.get(instance);
    const entry =
      cached && fingerprint !== null && cached.fingerprint === fingerprint
        ? cached
        : { fingerprint, prepared: prepareSolidBrushForQuery(instance) };
    this.nextCache.set(instance, entry);
    return entry.prepared;
  }

  /**
   * Turns a finished job into a query and swaps in the snapshot after the last
   * job.
   *
   * @param job Finished job.
   */
  private finishJob(job: SolidModelJob): void {
    this.built.push(new SolidPointQuery(job.model, job.prepared));
    this.jobs.shift();
    if (this.jobs.length > 0) {
      return;
    }
    this.queries = this.built;
    this.built = [];
    const swap = this.cache;
    this.cache = this.nextCache;
    this.nextCache = swap;
    this.nextCache.clear();
  }
}
