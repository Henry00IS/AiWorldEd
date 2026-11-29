import * as THREE from 'three';
import {
  solidScriptGeometryEdges,
  solidScriptGeometryEdgesAlong,
  solidScriptGeometryFaceHolds,
  solidScriptGeometryFacesOf,
  solidScriptGeometryMesh,
  solidScriptGeometryVerticesAt,
  solidScriptGeometryVerticesOf,
  type SolidScriptEdgeFacts,
  type SolidScriptFaceFacts,
  type SolidScriptGeometryLeaf,
  type SolidScriptVertexFacts,
} from './solid_script_geometry.js';
import { solidScriptGeometryLeafMatrix } from './solid_script_geometry_matrix.js';
import {
  SolidScriptFacePlaneLookup,
  SolidScriptPointGrid,
  solidScriptLookupLineAway,
  solidScriptLookupListsSame,
  solidScriptLookupOffsetDot,
  solidScriptLookupUnique,
} from './solid_script_element_lookup.js';
import { SolidScriptLineLookup } from './solid_script_line_lookup.js';
import type {
  SolidScriptElementEntry,
  SolidScriptElementFaceLookup,
  SolidScriptElementFaces,
  SolidScriptElementHeldLookup,
  SolidScriptElementPlane,
} from './solid_script_elements_entry.js';
import { solidScriptNameKey } from './solid_script_name_key.js';
import { solidScriptStructureClone } from './solid_script_structure_clone.js';
import { SOLID_SCRIPT_MODE_DEFAULT, type SolidScriptMode } from './solid_script_mode.js';
import {
  SolidScriptDictionary,
  SolidScriptElement,
  type SolidScriptDictionaryEntry,
  type SolidScriptElementKind,
  type SolidScriptValue,
} from './solid_script_value.js';

/** How the elements of a run find the latest version of a solid or mesh. */
export interface SolidScriptElementsHost {
  /**
   * Returns the latest version of a solid or mesh after later changes.
   *
   * @param leaf Solid or mesh as an element saw it.
   * @returns Latest version.
   */
  leafLatest(leaf: SolidScriptGeometryLeaf): SolidScriptGeometryLeaf;

  /**
   * Hears that a Dictionary the script made was read under a key it does not
   * have.
   *
   * @param dictionary Dictionary read.
   * @param written Key as written.
   */
  dataMissing?(dictionary: SolidScriptDictionary, written: string): void;
}

/** How close two directions must be to count as the same, as a dot product. */
const SOLID_SCRIPT_ELEMENTS_SAME = 0.9999;

/**
 * Keeps the geometry values of one run: every brush, face, edge and corner a
 * script holds is an id here, read again from the latest geometry whenever it
 * is used, with the user's .Data values beside it.
 */
export class SolidScriptElements {
  private readonly entries: SolidScriptElementEntry[] = [];
  /**
   * Elements by the solid or mesh they were read from, each list in the order
   * they were made, so a lookup only looks at the elements of one brush.
   */
  private readonly byLeaf = new Map<SolidScriptGeometryLeaf, SolidScriptElementEntry[]>();
  private readonly brushes = new Map<SolidScriptGeometryLeaf, SolidScriptElement>();
  /**
   * Bounds already read, by the ids of the elements, with the brushes they were
   * read from.
   */
  private readonly boundsKept = new Map<string, { leaves: SolidScriptGeometryLeaf[]; box: THREE.Box3 }>();
  /**
   * Held faces of each solid or mesh, keyed by the latest leaf, so a face
   * lookup only looks at faces of that brush, not every element of the run.
   */
  private readonly facesHeld = new Map<SolidScriptGeometryLeaf, SolidScriptElementFaces>();
  /** How many times bounds were worked out rather than read from what is kept. */
  boundsPasses = 0;
  /**
   * Changes whenever held planes or positions move, so filed lookups are made
   * again.
   */
  private lookupRevision = 0;
  /** Held faces filed by plane and outline, per store. */
  private readonly faceLookups = new WeakMap<SolidScriptElementFaces, SolidScriptElementFaceLookup>();
  /** Held corners and edges filed by position, per latest solid or mesh. */
  private readonly heldLookups = new WeakMap<SolidScriptGeometryLeaf, SolidScriptElementHeldLookup>();
  /**
   * Face corners by the face element they belong to, in the order they were
   * made.
   */
  private readonly cornersByOwner = new Map<SolidScriptElement, SolidScriptElementEntry[]>();
  /** Inherited Mode of a solid whose Mode field was left unset. */
  private readonly modeRoles = new WeakMap<SolidScriptGeometryLeaf, SolidScriptMode>();

  /** @param host Run the elements belong to. */
  constructor(private readonly host: SolidScriptElementsHost) {}

  /**
   * Records the Mode a solid inherits when its own Mode was left unset.
   *
   * @param leaf Solid.
   * @param role Inherited Mode.
   */
  modeRoleSet(leaf: SolidScriptGeometryLeaf, role: SolidScriptMode): void {
    this.modeRoles.set(leaf, role);
  }

  /**
   * Copies a solid's inherited Mode onto a later rewrite of the same brush.
   *
   * @param from Solid or mesh as first seen.
   * @param to Replacement.
   */
  modeRoleCopy(from: SolidScriptGeometryLeaf, to: SolidScriptGeometryLeaf): void {
    const role = this.modeRoleOf(from);
    if (role) this.modeRoles.set(to, role);
  }

  /**
   * Remembers that a later in-place write of a brush is still the same brush
   * element, not a new one.
   *
   * @param from Solid or mesh as first seen.
   * @param to Replacement.
   */
  brushRemember(from: SolidScriptGeometryLeaf, to: SolidScriptGeometryLeaf): void {
    const element = this.brushes.get(from) ?? this.brush(from);
    this.brushes.set(to, element);
  }

  /**
   * Reads the inherited Mode of a solid, following later rewrites.
   *
   * @param leaf Solid or mesh.
   * @returns Inherited Mode, or undefined when none was recorded.
   */
  modeRoleOf(leaf: SolidScriptGeometryLeaf): SolidScriptMode | undefined {
    const latest = this.host.leafLatest(leaf);
    return this.modeRoles.get(latest) ?? this.modeRoles.get(leaf);
  }

  /**
   * Reads the effective CSG Mode of a brush: the Mode that was set, or the
   * inherited insertion Mode, or Additive.
   *
   * @param leaf Solid or mesh.
   * @returns Mode word.
   */
  modeEffective(leaf: SolidScriptGeometryLeaf): SolidScriptMode {
    if (leaf.kind === 'solid' && leaf.mode) return leaf.mode;
    return this.modeRoleOf(leaf) ?? SOLID_SCRIPT_MODE_DEFAULT;
  }

  /**
   * Returns the entry of an element.
   *
   * @param element Element.
   * @returns Entry.
   */
  private entry(element: SolidScriptElement): SolidScriptElementEntry {
    const entry = this.entries[element.id - 1];
    if (!entry || entry.element !== element) throw new Error(`${String(element)} belongs to another run`);
    return entry;
  }

  /**
   * Returns the entry of an element that keeps Data; paths keep none.
   *
   * @param element Element.
   * @returns Entry.
   */
  private dataEntry(element: SolidScriptElement): SolidScriptElementEntry {
    if (element.kind === 'path')
      throw new Error('Paths have no Data; keep values for a path in a variable or a Dictionary');
    return this.entry(element);
  }

  /**
   * Makes a new element.
   *
   * @param kind What it stands for.
   * @param leaf Solid or mesh.
   * @param parts Plane, planes or position.
   * @returns Entry.
   */
  private add(
    kind: SolidScriptElementKind,
    leaf: SolidScriptGeometryLeaf,
    parts: Partial<SolidScriptElementEntry>,
  ): SolidScriptElementEntry {
    const entry: SolidScriptElementEntry = {
      element: new SolidScriptElement(kind, this.entries.length + 1, kind === 'brush' ? leaf.label : ''),
      leaf,
      data: new Map(),
      ...parts,
    };
    this.entries.push(entry);
    if (entry.owner) this.cornersByOwner.set(entry.owner, [...(this.cornersByOwner.get(entry.owner) ?? []), entry]);
    const held = this.byLeaf.get(leaf);
    if (held) held.push(entry);
    else this.byLeaf.set(leaf, [entry]);
    return entry;
  }

  /**
   * Files the elements read from a solid or mesh under the version that
   * replaced it, in the order they were made.
   *
   * @param from Solid or mesh replaced.
   * @param to Replacement.
   */
  private refile(from: SolidScriptGeometryLeaf, to: SolidScriptGeometryLeaf): void {
    const moved = this.byLeaf.get(from);
    if (!moved || from === to) return;
    this.lookupRevision++;
    this.byLeaf.delete(from);
    const held = this.byLeaf.get(to);
    this.byLeaf.set(to, held ? [...held, ...moved].sort((a, b) => a.element.id - b.element.id) : moved);
  }

  /**
   * Lists the elements of a solid or mesh as it is now, read from it or from
   * any earlier version of it, in the order they were made.
   *
   * @param latest Solid or mesh now.
   * @returns Entries.
   */
  private entriesOf(latest: SolidScriptGeometryLeaf): SolidScriptElementEntry[] {
    const lists: SolidScriptElementEntry[][] = [];
    for (const [leaf, held] of this.byLeaf) if (this.host.leafLatest(leaf) === latest) lists.push(held);
    if (lists.length < 2) return lists[0] ?? [];
    return lists.flat().sort((a, b) => a.element.id - b.element.id);
  }

  /**
   * Returns the brush element of a solid or mesh, the same one every time.
   *
   * @param leaf Solid or mesh.
   * @returns Brush element.
   */
  brush(leaf: SolidScriptGeometryLeaf): SolidScriptElement {
    const latest = this.host.leafLatest(leaf);
    const cached = this.brushes.get(latest) ?? this.brushes.get(leaf);
    if (cached) {
      cached.mesh = latest.kind === 'mesh';
      this.brushes.set(latest, cached);
      return cached;
    }
    const element = this.add('brush', leaf, {}).element;
    element.mesh = latest.kind === 'mesh';
    this.brushes.set(leaf, element);
    this.brushes.set(latest, element);
    return element;
  }

  /**
   * Returns the face element of a face read now; a face already held is the
   * same element, and a piece of a held face starts with its Data.
   *
   * @param face Face.
   * @returns Face element.
   */
  face(face: SolidScriptFaceFacts): SolidScriptElement {
    const latest = this.host.leafLatest(face.leaf);
    const known = this.faceKnown(latest, face);
    if (known && SolidScriptElements.outlineSame(known.plane!.corners, face.corners)) return known.element;
    const entry = this.add('face', latest, {
      plane: { normal: face.normal.clone(), corners: face.corners.map((corner) => corner.clone()) },
      faceIndex: face.index,
    });
    if (known) for (const [key, datum] of known.data) entry.data.set(key, { ...datum });
    this.faceIndexSet(latest, face.index, entry);
    return entry.element;
  }

  /**
   * Finds a held face of a solid or mesh: the same outline, else a face this
   * one is a piece of.
   *
   * @param latest Solid or mesh now.
   * @param face Face read now.
   * @returns Matching entry, or undefined.
   */
  private faceKnown(latest: SolidScriptGeometryLeaf, face: SolidScriptFaceFacts): SolidScriptElementEntry | undefined {
    const store = this.faceStore(latest);
    const byIndex = store.byIndex.get(face.index);
    if (byIndex?.plane && SolidScriptElements.planeHolds(byIndex.plane, face)) return byIndex;
    const holds = (entry: SolidScriptElementEntry): boolean =>
      !!entry.plane && SolidScriptElements.planeHolds(entry.plane, face);
    const lookup = this.faceLookup(store);
    const same = lookup.outlineFirst(
      face.corners,
      (entry) => holds(entry) && SolidScriptElements.outlineSame(entry.plane!.corners, face.corners),
    );
    if (same) return same;
    const held = lookup.planeFirst(face.center, face.normal, holds);
    return held === null ? SolidScriptElements.faceScan(store, face) : held;
  }

  /**
   * Finds a held face by looking at every held face of a store: the same
   * outline, else the first face this one is a piece of.
   *
   * @param store Held faces.
   * @param face Face read now.
   * @returns Matching entry, or undefined.
   */
  private static faceScan(
    store: SolidScriptElementFaces,
    face: SolidScriptFaceFacts,
  ): SolidScriptElementEntry | undefined {
    let inherited: SolidScriptElementEntry | undefined;
    for (const entry of store.list) {
      if (!entry.plane || !SolidScriptElements.planeHolds(entry.plane, face)) continue;
      if (SolidScriptElements.outlineSame(entry.plane.corners, face.corners)) return entry;
      inherited ??= entry;
    }
    return inherited;
  }

  /**
   * The held faces of a store filed by plane and outline, filing the faces held
   * since the last lookup, and filing all again after planes moved.
   *
   * @param store Held faces.
   * @returns Filed faces.
   */
  private faceLookup(store: SolidScriptElementFaces): SolidScriptFacePlaneLookup<SolidScriptElementEntry> {
    let kept = this.faceLookups.get(store);
    if (!kept || kept.revision !== this.lookupRevision) {
      kept = { revision: this.lookupRevision, lookup: new SolidScriptFacePlaneLookup(), filed: 0 };
      this.faceLookups.set(store, kept);
    }
    for (; kept.filed < store.list.length; kept.filed++) {
      const entry = store.list[kept.filed] as SolidScriptElementEntry;
      if (entry.plane) kept.lookup.add(entry.plane, entry, kept.filed);
    }
    return kept.lookup;
  }

  /**
   * The held corners and edges of a solid or mesh filed by position, filing
   * those held since the last lookup, and filing all again after positions
   * moved or the lists of held elements were joined.
   *
   * @param latest Solid or mesh now.
   * @returns Filed corners and edges.
   */
  private heldLookup(latest: SolidScriptGeometryLeaf): SolidScriptElementHeldLookup {
    const lists: SolidScriptElementEntry[][] = [];
    for (const [leaf, held] of this.byLeaf) if (this.host.leafLatest(leaf) === latest) lists.push(held);
    let kept = this.heldLookups.get(latest);
    if (!kept || kept.revision !== this.lookupRevision || !solidScriptLookupListsSame(kept.lists, lists)) {
      const edges = new SolidScriptFacePlaneLookup<SolidScriptElementEntry>();
      const points = solidScriptGeometryMesh(latest).points;
      const lines = SolidScriptLineLookup.around<SolidScriptElementEntry>(
        points,
        Math.max(8, Math.sqrt(points.length) / 2),
      );
      const vertices = new SolidScriptPointGrid<SolidScriptElementEntry>();
      kept = { revision: this.lookupRevision, vertices, edges, lines, lists, filed: [] };
      this.heldLookups.set(latest, kept);
    }
    lists.forEach((list, at) => SolidScriptElements.heldFile(kept, list, at));
    return kept;
  }

  /**
   * Files the corners and edges a list of held elements gained since it was
   * last filed.
   *
   * @param kept Filed corners and edges.
   * @param list Held elements of one solid or mesh.
   * @param at Number of the list among the filed lists.
   */
  private static heldFile(kept: SolidScriptElementHeldLookup, list: SolidScriptElementEntry[], at: number): void {
    for (let index = kept.filed[at] ?? 0; index < list.length; index++) {
      const entry = list[index] as SolidScriptElementEntry;
      if (entry.element.kind === 'vertex' && entry.position) kept.vertices.add(entry.position, entry, entry.element.id);
      if (entry.element.kind !== 'edge' || !entry.planes?.[0]) continue;
      kept.edges.add(entry.planes[0], entry, entry.element.id);
      if (entry.position) kept.lines.add(entry.position, entry, entry.element.id);
    }
    kept.filed[at] = list.length;
  }

  /**
   * Returns the held faces of a solid or mesh, moving the store onto the latest
   * leaf when a later change replaced it.
   *
   * @param latest Solid or mesh now.
   * @returns Held faces of that solid or mesh.
   */
  private faceStore(latest: SolidScriptGeometryLeaf): SolidScriptElementFaces {
    const direct = this.facesHeld.get(latest);
    if (direct) return direct;
    for (const [leaf, store] of this.facesHeld) {
      if (this.host.leafLatest(leaf) !== latest) continue;
      this.facesHeld.delete(leaf);
      this.facesHeld.set(latest, store);
      return store;
    }
    const store: SolidScriptElementFaces = { byIndex: new Map(), list: [] };
    this.facesHeld.set(latest, store);
    return store;
  }

  /**
   * Remembers a face id under the number it was made from.
   *
   * @param leaf Solid or mesh.
   * @param index Face number.
   * @param entry Entry.
   */
  private faceIndexSet(leaf: SolidScriptGeometryLeaf, index: number, entry: SolidScriptElementEntry): void {
    const store = this.faceStore(leaf);
    store.byIndex.set(index, entry);
    store.list.push(entry);
  }

  /**
   * Moves the faces a change moved without splitting them, such as Extrude Face
   * on a mesh, so their values stay the same faces and keep their Data.
   *
   * @param from The face before the change.
   * @param to The same face after it.
   */
  faceMoved(from: SolidScriptFaceFacts, to: SolidScriptFaceFacts): void {
    const offset = to.center.clone().sub(from.center);
    this.lookupRevision++;
    for (const entry of this.faceStore(this.host.leafLatest(from.leaf)).list) {
      if (!entry.plane || !SolidScriptElements.pieceOf(entry.plane, from)) continue;
      entry.plane = {
        normal: to.normal.clone(),
        corners: entry.plane.corners.map((corner) => corner.clone().add(offset)),
      };
    }
  }

  /**
   * Files the elements of a solid or mesh under its replacement, and moves the
   * stored planes and positions of held faces, edges and corners when a later
   * write is the same faces moved as one, so later reads still find them.
   *
   * @param from Solid or mesh as first seen.
   * @param to Replacement.
   */
  follow(from: SolidScriptGeometryLeaf, to: SolidScriptGeometryLeaf): void {
    this.refile(from, to);
    const matrix = solidScriptGeometryLeafMatrix(from, to);
    if (!matrix || matrix.equals(new THREE.Matrix4())) return;
    const normals = new THREE.Matrix3().getNormalMatrix(matrix);
    const linear = new THREE.Matrix3().setFromMatrix4(matrix);
    this.lookupRevision++;
    for (const entry of this.entriesOf(this.host.leafLatest(to))) this.entryFollow(entry, matrix, normals, linear);
  }

  /**
   * Applies a move to one held element.
   *
   * @param entry Entry.
   * @param matrix Point transform.
   * @param normals Direction transform.
   */
  private entryFollow(
    entry: SolidScriptElementEntry,
    matrix: THREE.Matrix4,
    normals: THREE.Matrix3,
    linear: THREE.Matrix3,
  ): void {
    if (entry.plane) entry.plane = SolidScriptElements.planeFollow(entry.plane, matrix, normals);
    if (entry.planes)
      entry.planes = [
        SolidScriptElements.planeFollow(entry.planes[0], matrix, normals),
        entry.planes[1] ? SolidScriptElements.planeFollow(entry.planes[1], matrix, normals) : null,
      ];
    if (entry.position) entry.position = entry.position.clone().applyMatrix4(matrix);
    if (entry.direction) entry.direction = entry.direction.clone().applyMatrix3(linear).normalize();
  }

  /**
   * Moves a stored plane.
   *
   * @param plane Plane and outline.
   * @param matrix Point transform.
   * @param normals Direction transform.
   * @returns Moved plane.
   */
  private static planeFollow(
    plane: SolidScriptElementPlane,
    matrix: THREE.Matrix4,
    normals: THREE.Matrix3,
  ): SolidScriptElementPlane {
    return {
      normal: plane.normal.clone().applyMatrix3(normals).normalize(),
      corners: plane.corners.map((corner) => corner.clone().applyMatrix4(matrix)),
    };
  }

  /**
   * Reads the box around every corner of some elements in one pass, kept until
   * the list or a brush in it changes.
   *
   * @param items Brushes, faces, edges or corners.
   * @returns Box; do not change it.
   */
  bounds(items: readonly SolidScriptElement[]): THREE.Box3 {
    const key = items.map((item) => item.id).join(',');
    const leaves = items.map((item) => this.leaf(item));
    const kept = this.boundsKept.get(key);
    if (kept && kept.leaves.every((leaf, index) => leaf === leaves[index])) return kept.box;
    this.boundsPasses++;
    const box = new THREE.Box3().setFromPoints(
      items.flatMap((item) => this.vertices(item).map((vertex) => vertex.position)),
    );
    if (this.boundsKept.size >= 1000) this.boundsKept.clear();
    this.boundsKept.set(key, { leaves, box });
    return box;
  }

  /**
   * Returns the edge element of an edge read now.
   *
   * @param edge Edge.
   * @returns Edge element.
   */
  edge(edge: SolidScriptEdgeFacts): SolidScriptElement {
    const latest = this.host.leafLatest(edge.faces[0].leaf);
    const known = this.edgeKnown(latest, edge);
    if (known) return known.element;
    const plane = (face: SolidScriptFaceFacts | null): SolidScriptElementPlane | null =>
      face ? { normal: face.normal.clone(), corners: face.corners.map((corner) => corner.clone()) } : null;
    return this.add('edge', latest, {
      planes: [plane(edge.faces[0])!, plane(edge.faces[1])],
      position: edge.center.clone(),
      direction: edge.direction.clone(),
    }).element;
  }

  /**
   * Finds the first held edge an edge read now is, from the held edges near its
   * line, else from those whose first plane may hold one of its faces, or from
   * every held element when neither can be looked up.
   *
   * @param latest Solid or mesh now.
   * @param edge Edge read now.
   * @returns Held edge, or undefined.
   */
  private edgeKnown(latest: SolidScriptGeometryLeaf, edge: SolidScriptEdgeFacts): SolidScriptElementEntry | undefined {
    const matches = (entry: SolidScriptElementEntry): boolean => SolidScriptElements.edgeMatches(entry, edge);
    const held = this.heldLookup(latest);
    const along = held.lines.first(edge.start, edge.direction, matches);
    if (along !== null) return along;
    const lookup = held.edges;
    const found = edge.faces.flatMap((face) => (face ? [lookup.planeFirst(face.center, face.normal, matches)] : []));
    if (found.includes(null))
      return this.entriesOf(latest).find((entry) => entry.element.kind === 'edge' && matches(entry));
    const known = found.filter((entry): entry is SolidScriptElementEntry => !!entry);
    return known.reduce<SolidScriptElementEntry | undefined>(
      (best, entry) => (!best || entry.element.id < best.element.id ? entry : best),
      undefined,
    );
  }

  /**
   * Returns the vertex element of a corner point read now.
   *
   * @param leaf Solid or mesh it belongs to.
   * @param vertex Corner point.
   * @returns Vertex element.
   */
  vertex(leaf: SolidScriptGeometryLeaf, vertex: SolidScriptVertexFacts): SolidScriptElement {
    const latest = this.host.leafLatest(leaf);
    const known = this.heldLookup(latest).vertices.first(
      vertex.position,
      1e-6,
      (entry) => entry.position!.distanceTo(vertex.position) < 1e-6,
    );
    return known ? known.element : this.add('vertex', latest, { position: vertex.position.clone() }).element;
  }

  /**
   * Returns the element of one face's use of one of its corners, the same one
   * every time.
   *
   * @param face Face read now.
   * @param index Corner number in the face, from 0.
   * @returns Face corner element.
   */
  faceCorner(face: SolidScriptFaceFacts, index: number): SolidScriptElement {
    const owner = this.face(face);
    const position = face.corners[index] ?? face.center;
    for (const entry of this.cornersByOwner.get(owner) ?? [])
      if ((entry.position?.distanceTo(position) ?? 1) < 1e-6) return entry.element;
    return this.add('facecorner', this.host.leafLatest(face.leaf), { owner, position: position.clone() }).element;
  }

  /**
   * Finds a face corner now: the piece of its face that still has a corner
   * where it was, and the corner's number there.
   *
   * @param element Face corner element.
   * @returns Face and corner number, or undefined when it was cut away.
   */
  faceCornerAt(element: SolidScriptElement): { face: SolidScriptFaceFacts; index: number } | undefined {
    const entry = this.entry(element);
    const position = entry.position;
    if (!entry.owner || !position) return undefined;
    for (const face of this.faces(entry.owner)) {
      const index = face.corners.findIndex((corner) => corner.distanceTo(position) < 1e-6);
      if (index >= 0) return { face, index };
    }
    return undefined;
  }

  /**
   * Returns the latest solid or mesh of an element.
   *
   * @param element Brush, face, edge or vertex.
   * @returns Solid or mesh.
   */
  leaf(element: SolidScriptElement): SolidScriptGeometryLeaf {
    const latest = this.host.leafLatest(this.entry(element).leaf);
    if (element.kind === 'brush') element.mesh = latest.kind === 'mesh';
    return latest;
  }

  /**
   * Reads the faces of a face element now: every piece it split into. A face
   * that was cut away has none.
   *
   * @param element Face element.
   * @returns Faces.
   */
  faces(element: SolidScriptElement): SolidScriptFaceFacts[] {
    const entry = this.entry(element);
    const faces = solidScriptGeometryFacesOf(this.leaf(element));
    if (element.kind === 'brush') return faces.slice();
    if (element.kind !== 'face' || !entry.plane) return [];
    const at = entry.faceIndex !== undefined ? faces[entry.faceIndex] : undefined;
    if (at && SolidScriptElements.outlineSame(entry.plane.corners, at.corners)) return [at];
    return faces.filter((face) => SolidScriptElements.pieceOf(entry.plane!, face));
  }

  /**
   * Reads the edges of an element now: a brush's or a face's edges, or the edge
   * itself, possibly in pieces.
   *
   * @param element Element.
   * @returns Edges.
   */
  edges(element: SolidScriptElement): SolidScriptEdgeFacts[] {
    const entry = this.entry(element);
    const leaf = this.leaf(element);
    if (element.kind === 'brush') return solidScriptGeometryEdges([leaf]);
    if (element.kind === 'edge') return this.edgePieces(entry, leaf);
    if (element.kind !== 'face') return [];
    return solidScriptGeometryEdges([leaf]).filter((edge) =>
      edge.faces.some((face) => face && SolidScriptElements.pieceOf(entry.plane!, face)),
    );
  }

  /**
   * Reads the pieces of a held edge from the line they share, then keeps only
   * those that still meet the same faces.
   *
   * @param entry Edge entry.
   * @param leaf Latest solid or mesh.
   * @returns Pieces.
   */
  private edgePieces(entry: SolidScriptElementEntry, leaf: SolidScriptGeometryLeaf): SolidScriptEdgeFacts[] {
    const edges =
      entry.position && entry.direction
        ? solidScriptGeometryEdgesAlong(leaf, entry.position, entry.direction)
        : solidScriptGeometryEdges([leaf]);
    return edges.filter((edge) => SolidScriptElements.edgeMatches(entry, edge));
  }

  /**
   * Reads the corner points of an element now.
   *
   * @param element Element.
   * @returns Corner points.
   */
  vertices(element: SolidScriptElement): SolidScriptVertexFacts[] {
    const entry = this.entry(element);
    const leaf = this.leaf(element);
    const all = solidScriptGeometryVerticesOf(leaf);
    if (element.kind === 'brush') return SolidScriptElements.unique(all);
    if (element.kind === 'vertex') {
      const at = solidScriptGeometryVerticesAt(leaf, entry.position!);
      return at.length ? at : all.filter((vertex) => vertex.position.distanceTo(entry.position!) < 1e-6);
    }
    const corners =
      element.kind === 'face'
        ? this.faces(element).flatMap((face) => face.corners)
        : this.edges(element).flatMap((edge) => [edge.start, edge.end]);
    return SolidScriptElements.unique(
      all.filter((vertex) => corners.some((corner) => corner.distanceTo(vertex.position) < 1e-6)),
    );
  }

  /**
   * Keeps one corner point per position.
   *
   * @param vertices Corner points.
   * @returns Corner points.
   */
  private static unique(vertices: readonly SolidScriptVertexFacts[]): SolidScriptVertexFacts[] {
    return solidScriptLookupUnique(vertices, (vertex) => vertex.position, 1e-6);
  }

  /**
   * Returns the brush an element belongs to.
   *
   * @param element Face, edge or vertex.
   * @returns Brush element.
   */
  parent(element: SolidScriptElement): SolidScriptElement {
    return this.brush(this.leaf(element));
  }

  /**
   * Returns the Data value of an element, a Dictionary that shares its values
   * with the element; a Dictionary is its own Data.
   *
   * @param element Element.
   * @returns Data element.
   */
  data(element: SolidScriptElement): SolidScriptDictionary {
    if (element instanceof SolidScriptDictionary) return element;
    const entry = this.dataEntry(element);
    if (entry.dataElement) return entry.dataElement;
    const dictionary = new SolidScriptDictionary(entry.data, this.entries.length + 1);
    this.add('data', entry.leaf, { data: entry.data, element: dictionary });
    entry.dataElement = dictionary;
    return dictionary;
  }

  /**
   * Returns the values of an element or its Data, by folded key.
   *
   * @param element Element, its Data or a Dictionary.
   * @returns Values.
   */
  private dataValues(element: SolidScriptElement): Map<string, SolidScriptDictionaryEntry> {
    return element instanceof SolidScriptDictionary ? element.entries : this.dataEntry(element).data;
  }

  /**
   * Tells whether a user value under .Data has been set.
   *
   * @param element Element, its Data or a Dictionary.
   * @param key Key, folded or as written.
   * @returns True when the key has a value.
   */
  dataHas(element: SolidScriptElement, key: string): boolean {
    return this.dataValues(element).has(solidScriptNameKey(key));
  }

  /**
   * Reads one user value; a key never set reads as empty, and on a Dictionary
   * the script made it is reported to the host.
   *
   * @param element Element, its Data or a Dictionary.
   * @param key Key, folded.
   * @param written Key as written, for the report.
   * @returns Value.
   */
  dataRead(element: SolidScriptElement, key: string, written = key): SolidScriptValue {
    const entry = this.dataValues(element).get(key);
    if (entry) return entry.value;
    if (element instanceof SolidScriptDictionary && element.id <= 0) this.host.dataMissing?.(element, written);
    return '';
  }

  /**
   * Writes one user value.
   *
   * @param element Element, its Data or a Dictionary.
   * @param key Key, folded.
   * @param name Key as written.
   * @param value Value.
   */
  dataWrite(element: SolidScriptElement, key: string, name: string, value: SolidScriptValue): void {
    this.dataValues(element).set(key, { name, value });
  }

  /**
   * Removes one user value, so it reads as empty again.
   *
   * @param element Element, its Data or a Dictionary.
   * @param key Key, folded.
   */
  dataRemove(element: SolidScriptElement, key: string): void {
    this.dataValues(element).delete(key);
  }

  /**
   * Lists the user values of a Data element or a Dictionary.
   *
   * @param element Data element or Dictionary.
   * @returns Keys as written with their values.
   */
  dataEntries(element: SolidScriptElement): SolidScriptDictionaryEntry[] {
    return [...this.dataValues(element).values()].map((datum) => ({ ...datum }));
  }

  /**
   * Lists the held faces, edges, corners and face corners of a solid or mesh,
   * the parts that keep Data of their own.
   *
   * @param leaf Solid or mesh.
   * @returns Entries, in the order they were made.
   */
  private partEntries(leaf: SolidScriptGeometryLeaf): SolidScriptElementEntry[] {
    return this.entriesOf(this.host.leafLatest(leaf)).filter(
      (entry) => entry.element.kind !== 'brush' && entry.element.kind !== 'data',
    );
  }

  /**
   * Lists every value kept under the .Data of a solid or mesh and of its held
   * faces, edges, corners and face corners.
   *
   * @param element Solid or mesh.
   * @returns Values.
   */
  dataValuesAll(element: SolidScriptElement): SolidScriptValue[] {
    const parts = this.partEntries(this.leaf(element)).flatMap((entry) => [...entry.data.values()]);
    return [...this.dataEntries(element), ...parts].map((datum) => datum.value);
  }

  /**
   * Gives a copy of a solid or mesh the held faces, edges, corners and face
   * corners of the original, each with its own copy of the Data it keeps, so
   * the copy reads the same values and shares none of them.
   *
   * @param from Solid or mesh copied.
   * @param to The copy.
   * @param copy Copies one Data value.
   */
  partsCopy(
    from: SolidScriptGeometryLeaf,
    to: SolidScriptGeometryLeaf,
    copy: (value: SolidScriptValue) => SolidScriptValue,
  ): void {
    const made = new Map<SolidScriptElement, SolidScriptElement>();
    for (const entry of this.partEntries(from)) {
      const data = new Map(
        [...entry.data].map(([key, datum]) => [key, { name: datum.name, value: copy(datum.value) }]),
      );
      const owner = entry.owner ? made.get(entry.owner) : undefined;
      const kept = this.add(entry.element.kind, to, {
        ...SolidScriptElements.entryShapeCopy(entry),
        ...(owner ? { owner } : {}),
        data,
      });
      made.set(entry.element, kept.element);
      if (kept.plane && kept.faceIndex !== undefined) this.faceIndexSet(to, kept.faceIndex, kept);
    }
  }

  /**
   * Copies where a held face, edge, corner or face corner lies.
   *
   * @param entry Entry.
   * @returns Plane, planes, position, direction and face number, copied.
   */
  private static entryShapeCopy(entry: SolidScriptElementEntry): Partial<SolidScriptElementEntry> {
    const shape: Partial<SolidScriptElementEntry> = {};
    if (entry.plane) shape.plane = solidScriptStructureClone(entry.plane);
    if (entry.planes) shape.planes = solidScriptStructureClone(entry.planes);
    if (entry.position) shape.position = entry.position.clone();
    if (entry.direction) shape.direction = entry.direction.clone();
    if (entry.faceIndex !== undefined) shape.faceIndex = entry.faceIndex;
    return shape;
  }

  /**
   * Tells whether a face lies on a plane.
   *
   * @param plane Plane.
   * @param face Face.
   * @returns True when it does.
   */
  private static planeHolds(plane: SolidScriptElementPlane, face: SolidScriptFaceFacts): boolean {
    return (
      plane.normal.dot(face.normal) > SOLID_SCRIPT_ELEMENTS_SAME &&
      Math.abs(solidScriptLookupOffsetDot(face.center, plane.corners[0]!, plane.normal)) < 1e-5
    );
  }

  /**
   * Tells whether a face is the face of a plane or a piece of it: on the plane,
   * with its middle inside the outline the face had.
   *
   * @param plane Plane and outline.
   * @param face Face read now.
   * @returns True when it is.
   */
  private static pieceOf(plane: SolidScriptElementPlane, face: SolidScriptFaceFacts): boolean {
    return (
      SolidScriptElements.planeHolds(plane, face) &&
      solidScriptGeometryFaceHolds(plane.corners, plane.normal, face.center)
    );
  }

  /**
   * Tells whether two outlines have the same corners.
   *
   * @param a Corners.
   * @param b Corners.
   * @returns True when they do.
   */
  private static outlineSame(a: readonly THREE.Vector3[], b: readonly THREE.Vector3[]): boolean {
    return a.length === b.length && a.every((corner) => b.some((other) => other.distanceTo(corner) < 1e-6));
  }

  /**
   * Tells whether an edge read now is the edge of an entry: between faces on
   * the same planes, on the same line.
   *
   * @param entry Edge entry.
   * @param edge Edge read now.
   * @returns True when it is.
   */
  private static edgeMatches(entry: SolidScriptElementEntry, edge: SolidScriptEdgeFacts): boolean {
    const [first, second] = entry.planes ?? [];
    if (!first) return false;
    const away = (): boolean => !(solidScriptLookupLineAway(entry.position!, edge.start, edge.direction) < 1e-5);
    if (entry.position && away()) return false;
    const on = (plane: SolidScriptElementPlane | null | undefined, face: SolidScriptFaceFacts | null): boolean =>
      !plane ? !face : !!face && SolidScriptElements.planeHolds(plane, face);
    const [a, b] = edge.faces;
    if (!((on(first, a) && on(second, b)) || (on(first, b) && on(second, a)))) return false;
    return !away();
  }
}
