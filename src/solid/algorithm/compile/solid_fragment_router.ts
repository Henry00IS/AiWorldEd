import * as THREE from 'three';
import { SurfaceCategory } from '@/solid/types/surface_category.js';
import type { SolidBrush } from '@/solid/brush/solid_brush.js';
import type { SolidPlane } from '@/solid/brush/solid_plane.js';
import { BrushMembership } from '@/solid/algorithm/spatial/brush_membership.js';
import { BrushMembershipAlignedFaceReach } from '@/solid/algorithm/spatial/brush_membership_aligned_face_reach.js';
import { SOLID_FAT_PLANE_EPSILON } from '@/solid/algorithm/math/solid_math_constants.js';
import type { PreparedBrush } from './solid_compile_types.js';
import { SolidCsgTree } from './solid_csg_tree.js';
import type { SolidFragmentClassificationMemo } from './solid_fragment_classification_memo.js';
import type { SolidAlgorithmRoutingTable } from '@/solid/algorithm/routing/solid_algorithm_routing_table.js';
import { SolidAlgorithmRoutingTableCache } from '@/solid/algorithm/routing/solid_algorithm_routing_table_cache.js';
import { SOLID_ALGORITHM_INFINITE_PREPARED_INDEX } from '@/solid/algorithm/routing/solid_algorithm_compact_node.js';
import type { SolidAlgorithmFaceRoutePlan } from '@/solid/algorithm/routing/solid_algorithm_face_route_plan.js';

/** Marker for "no peer classified yet" in the per-route classification cache. */
const SOLID_FRAGMENT_ROUTER_NO_PEER = -3;

/** Probe position between the fragment centroid (0) and one of its corners (1). */
const SOLID_FRAGMENT_ROUTER_PROBE_FRACTION = 0.5;

/**
 * Least distance, in metres, a fragment centroid must lie beyond a crossing
 * peer plane for the fragment to count as wholly beyond it.
 */
const SOLID_FRAGMENT_ROUTER_BEYOND_CENTROID_DISTANCE = 1e-5;

/**
 * Distance, in metres, a fragment corner may lie inside a crossing peer plane
 * and still count as touching it.
 */
const SOLID_FRAGMENT_ROUTER_TOUCH_TOLERANCE = 1e-7;

/**
 * Routes fragment surface categories through per-subject routing tables
 * (compact hierarchy, touch locality, infinite inverted brush).
 */
export class SolidFragmentRouter {
  private invertedWorld = false;
  private csgTree: SolidCsgTree | null = null;
  private readonly routingTables = new SolidAlgorithmRoutingTableCache();
  private readonly scratchCentroid = new THREE.Vector3();
  private readonly scratchProbe = new THREE.Vector3();
  private activeFragment: readonly THREE.Vector3[] = [];
  private activeClassificationMemo: SolidFragmentClassificationMemo | null = null;
  private lastClassifiedPeerIndex = SOLID_FRAGMENT_ROUTER_NO_PEER;
  private lastClassifiedCategory: SurfaceCategory = SurfaceCategory.Outside;
  private planPrepared: readonly PreparedBrush[] = [];
  private planNormal = new THREE.Vector3(0, 1, 0);
  /** Plan classifier created once so routing a fragment allocates no closure. */
  private readonly classifyForPlan = (preparedIndex: number): SurfaceCategory => {
    const peer = this.planPrepared[preparedIndex];
    return peer ? this.classifyCentroidAgainstPeer(preparedIndex, peer, this.planNormal) : SurfaceCategory.Outside;
  };

  /**
   * Kept for call-site compatibility.
   *
   * @param _value Unused.
   */
  setHasIntersectingOperations(_value: boolean): void {
    void _value;
  }

  /**
   * Sets inverted-world mode (infinite brush in the hierarchy).
   *
   * @param value True when inverted world is enabled.
   */
  setInvertedWorld(value: boolean): void {
    this.invertedWorld = value;
  }

  /**
   * Installs the CSG tree for compact-hierarchy construction.
   *
   * @param tree Hierarchical tree, or null for flat prepared order.
   */
  setCsgTree(tree: SolidCsgTree | null): void {
    this.csgTree = tree;
  }

  /** Clears cached routing tables. */
  clearRoutingTables(): void {
    this.forgetResolvedTable();
    this.routingTables.clear();
  }

  /**
   * Drops cached tables after brush removal or reorder.
   *
   * @param brushId Brush instance id.
   */
  invalidateRoutingTable(brushId: string): void {
    this.forgetResolvedTable();
    this.routingTables.invalidateBrush(brushId);
  }

  /**
   * Routes a fragment through the subject's routing table.
   *
   * @param fragment Fragment polygon.
   * @param normal Face normal.
   * @param prepared All brushes.
   * @param subjectIndex Subject brush index.
   * @param interactionPeerIndices Peers with a surface loop on the parent face
   *   (CreateIntersectionLoops presence). When omitted, relative columns are
   *   used whenever the fragment is not Outside the peer.
   * @param classificationMemo Optional per-fragment memo of peer
   *   classifications to consult and fill.
   * @returns Final routed category.
   */
  routeFragmentCategory(
    fragment: THREE.Vector3[],
    normal: THREE.Vector3,
    prepared: PreparedBrush[],
    subjectIndex: number,
    interactionPeerIndices?: ReadonlySet<number>,
    classificationMemo?: SolidFragmentClassificationMemo,
  ): SurfaceCategory {
    BrushMembership.polygonCentroidInto(fragment, this.scratchCentroid);
    this.activeFragment = fragment;
    this.activeClassificationMemo = classificationMemo ?? null;
    this.lastClassifiedPeerIndex = SOLID_FRAGMENT_ROUTER_NO_PEER;
    const table = this.resolveTable(prepared, subjectIndex);
    return table.route(
      (preparedIndex) => this.classifyForTable(preparedIndex, subjectIndex, prepared, normal),
      (preparedIndex) =>
        this.hasSurfaceInteractionForTable(preparedIndex, subjectIndex, prepared, normal, interactionPeerIndices),
    );
  }

  /**
   * Routes a fragment through a face routing plan, classifying only the peers
   * the plan could not resolve for the whole face.
   *
   * @param fragment Fragment polygon.
   * @param normal Face normal.
   * @param prepared All brushes.
   * @param plan Routing plan of the fragment's face.
   * @param classificationMemo Per-fragment memo of peer classifications to
   *   consult and fill.
   * @returns Final routed category.
   */
  routeFragmentWithPlan(
    fragment: THREE.Vector3[],
    normal: THREE.Vector3,
    prepared: PreparedBrush[],
    plan: SolidAlgorithmFaceRoutePlan,
    classificationMemo: SolidFragmentClassificationMemo,
  ): SurfaceCategory {
    BrushMembership.polygonCentroidInto(fragment, this.scratchCentroid);
    this.activeFragment = fragment;
    this.activeClassificationMemo = classificationMemo;
    this.lastClassifiedPeerIndex = SOLID_FRAGMENT_ROUTER_NO_PEER;
    this.planPrepared = prepared;
    this.planNormal = normal;
    return plan.route(this.classifyForPlan);
  }

  /**
   * Classifies the current fragment centroid against one peer, consulting and
   * filling the active classification memo when one is installed.
   *
   * @param preparedIndex Peer prepared index.
   * @param peer Peer prepared brush.
   * @param normal Fragment normal.
   * @returns Relative category of the centroid.
   */
  private classifyCentroidAgainstPeer(
    preparedIndex: number,
    peer: PreparedBrush,
    normal: THREE.Vector3,
  ): SurfaceCategory {
    if (preparedIndex === this.lastClassifiedPeerIndex) {
      return this.lastClassifiedCategory;
    }
    const memo = this.activeClassificationMemo;
    const remembered = memo?.categoryFor(preparedIndex, peer.brush);
    const category = remembered ?? this.classifyActiveFragment(peer.brush, normal);
    if (memo && remembered === undefined) {
      memo.remember(preparedIndex, peer.brush, category);
    }
    this.lastClassifiedPeerIndex = preparedIndex;
    this.lastClassifiedCategory = category;
    return category;
  }

  /**
   * Classifies the active fragment against a peer by its centroid. A centroid
   * inside or on the peer is overruled to Outside when the fragment reaches
   * clearly past a peer plane that crosses it through the centroid, because
   * such a plane runs through the fragment instead of bounding it, or when the
   * fragment lies wholly beyond such a plane, only touching it. A centroid
   * aligned with a peer face is overruled to Outside when it lies along that
   * face's plane clearly beside the face: it only sits in the fat band of a
   * thin peer wedge, and no peer face covers it.
   *
   * @param brush Peer brush.
   * @param normal Fragment normal.
   * @returns Relative category of the fragment.
   */
  private classifyActiveFragment(brush: SolidBrush, normal: THREE.Vector3): SurfaceCategory {
    const category = BrushMembership.classifyPoint(this.scratchCentroid, brush, normal);
    if (category === SurfaceCategory.Outside || this.isCentroidBesideAlignedFace(category, brush)) {
      return SurfaceCategory.Outside;
    }
    for (const plane of brush.planes) {
      if (
        BrushMembership.isOnCrossingPlane(this.scratchCentroid, plane, normal) &&
        (this.activeFragmentReachesPastPlane(plane) || this.activeFragmentLiesBeyondPlane(plane))
      ) {
        return SurfaceCategory.Outside;
      }
    }
    return category;
  }

  /**
   * Returns true when the centroid was found aligned with a peer face but lies
   * clearly beside that face's outline.
   *
   * @param category Category the centroid got against the peer.
   * @param brush Peer brush.
   * @returns True if the alignment is only the fat band of a thin wedge.
   */
  private isCentroidBesideAlignedFace(category: SurfaceCategory, brush: SolidBrush): boolean {
    const aligned = category === SurfaceCategory.Aligned || category === SurfaceCategory.ReverseAligned;
    return aligned && BrushMembershipAlignedFaceReach.isPointOffClosestFace(this.scratchCentroid, brush);
  }

  /**
   * Returns true when a point halfway from the active fragment's centroid to
   * one of its corners lies clearly on the outer side of a plane.
   *
   * @param plane Plane to test.
   * @returns True if the fragment reaches past the plane's fat band.
   */
  private activeFragmentReachesPastPlane(plane: SolidPlane): boolean {
    for (const corner of this.activeFragment) {
      this.scratchProbe.lerpVectors(this.scratchCentroid, corner, SOLID_FRAGMENT_ROUTER_PROBE_FRACTION);
      if (plane.signedDistance(this.scratchProbe) > SOLID_FAT_PLANE_EPSILON) {
        return true;
      }
    }
    return false;
  }

  /**
   * Returns true when the active fragment lies wholly on the outer side of a
   * plane, touching it at most along an edge, with its centroid measurably
   * beyond it. Within the fat band such a fragment would count as inside the
   * peer, yet no part of it is.
   *
   * @param plane Plane to test.
   * @returns True if the fragment lies beyond the plane.
   */
  private activeFragmentLiesBeyondPlane(plane: SolidPlane): boolean {
    if (plane.signedDistance(this.scratchCentroid) <= SOLID_FRAGMENT_ROUTER_BEYOND_CENTROID_DISTANCE) {
      return false;
    }
    return this.activeFragment.every(
      (corner) => plane.signedDistance(corner) >= -SOLID_FRAGMENT_ROUTER_TOUCH_TOLERANCE,
    );
  }

  /**
   * Resolves or builds the routing table for a subject.
   *
   * @param prepared Prepared brushes.
   * @param subjectIndex Subject index.
   * @returns Routing table.
   */
  resolveTable(prepared: PreparedBrush[], subjectIndex: number): SolidAlgorithmRoutingTable {
    if (
      this.resolvedPrepared === prepared &&
      this.resolvedSubject === subjectIndex &&
      this.resolvedTable !== null &&
      this.resolvedTree === this.csgTree &&
      this.resolvedInverted === this.invertedWorld
    ) {
      return this.resolvedTable;
    }
    const tree = this.csgTree ?? SolidCsgTree.fromPreparedFlat(prepared);
    const table = this.routingTables.getOrBuild(prepared, subjectIndex, tree, this.invertedWorld, false);
    this.resolvedPrepared = prepared;
    this.resolvedSubject = subjectIndex;
    this.resolvedTable = table;
    this.resolvedTree = this.csgTree;
    this.resolvedInverted = this.invertedWorld;
    return table;
  }

  /** Drops the remembered per-subject table so the next resolve hits the cache. */
  private forgetResolvedTable(): void {
    this.resolvedPrepared = null;
    this.resolvedTable = null;
    this.resolvedTree = null;
  }

  /*
   * Last resolved routing table. Every fragment of one subject routes through
   * the same table, and the prepared array is rebuilt for every compile, so
   * (prepared identity, subject, tree, inverted) identifies it without
   * rebuilding the string cache key per fragment.
   */
  private resolvedPrepared: PreparedBrush[] | null = null;
  private resolvedSubject = -1;
  private resolvedTable: SolidAlgorithmRoutingTable | null = null;
  private resolvedTree: SolidCsgTree | null = null;
  private resolvedInverted = false;

  /**
   * Classifies the fragment centroid against one table step brush.
   *
   * @param preparedIndex Step brush index (may be infinite).
   * @param subjectIndex Subject index.
   * @param prepared Prepared brushes.
   * @param normal Face normal.
   * @returns Relative category.
   */
  private classifyForTable(
    preparedIndex: number,
    subjectIndex: number,
    prepared: PreparedBrush[],
    normal: THREE.Vector3,
  ): SurfaceCategory {
    if (preparedIndex === SOLID_ALGORITHM_INFINITE_PREPARED_INDEX) {
      return SurfaceCategory.Inside;
    }
    if (preparedIndex === subjectIndex) {
      return SurfaceCategory.SelfAligned;
    }
    const peer = prepared[preparedIndex];
    if (!peer) {
      return SurfaceCategory.Outside;
    }
    return this.classifyCentroidAgainstPeer(preparedIndex, peer, normal);
  }

  /**
   * Returns whether this fragment should use relative category columns for a
   * peer (PerformCSG intersection-loop path) rather than Outside-only.
   * Face-level interaction peers replace per-fragment plane scans; non-Outside
   * relative categories still count as loops (submerged / coplanar pieces).
   *
   * @param preparedIndex Step brush index.
   * @param subjectIndex Subject index.
   * @param prepared Prepared brushes.
   * @param normal Face normal.
   * @param interactionPeerIndices Face-level loop peers, when known.
   * @returns True when relative columns may apply.
   */
  private hasSurfaceInteractionForTable(
    preparedIndex: number,
    subjectIndex: number,
    prepared: PreparedBrush[],
    normal: THREE.Vector3,
    interactionPeerIndices: ReadonlySet<number> | undefined,
  ): boolean {
    if (preparedIndex === SOLID_ALGORITHM_INFINITE_PREPARED_INDEX) {
      return true;
    }
    if (preparedIndex === subjectIndex) {
      return true;
    }
    if (interactionPeerIndices && interactionPeerIndices.has(preparedIndex)) {
      return true;
    }
    const peer = prepared[preparedIndex];
    if (!peer) {
      return false;
    }
    const relative = this.classifyCentroidAgainstPeer(preparedIndex, peer, normal);
    return relative !== SurfaceCategory.Outside;
  }
}
