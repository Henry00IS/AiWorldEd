import type * as THREE from 'three';
import type { SolidScriptFacePlaneLookup, SolidScriptPointGrid } from './solid_script_element_lookup.js';
import type { SolidScriptGeometryLeaf } from './solid_script_geometry.js';
import type { SolidScriptLineLookup } from './solid_script_line_lookup.js';
import type { SolidScriptDictionary, SolidScriptDictionaryEntry, SolidScriptElement } from './solid_script_value.js';

/** A plane a face lies on, with the outline the face had when its id was made. */
export interface SolidScriptElementPlane {
  normal: THREE.Vector3;
  /** Corners of the face when the id was made; pieces inside it are the face. */
  corners: THREE.Vector3[];
}

/** What an element id stands for. */
export interface SolidScriptElementEntry {
  element: SolidScriptElement;
  /**
   * The solid or mesh as it was when the id was made; read through the run's
   * latest.
   */
  leaf: SolidScriptGeometryLeaf;
  /** Face: its plane and outline. */
  plane?: SolidScriptElementPlane;
  /** Edge: the planes of its two faces. */
  planes?: [SolidScriptElementPlane, SolidScriptElementPlane | null];
  /** Vertex: where it was. Edge: a point on its line. */
  position?: THREE.Vector3;
  /** Edge: unit direction along its line. */
  direction?: THREE.Vector3;
  /** Face corner: the face it belongs to. */
  owner?: SolidScriptElement;
  /** Face: its number on the solid or mesh when the id was made. */
  faceIndex?: number;
  /** The user's own values, by key. */
  data: Map<string, SolidScriptDictionaryEntry>;
  /** The Data value of the element, made on first read. */
  dataElement?: SolidScriptDictionary;
}

/** Held faces of one solid or mesh. */
export interface SolidScriptElementFaces {
  /** Face ids by the face number they were made from. */
  byIndex: Map<number, SolidScriptElementEntry>;
  /** Every face already held on this solid or mesh. */
  list: SolidScriptElementEntry[];
}

/** Held faces of one store filed for lookups, with how many are filed. */
export interface SolidScriptElementFaceLookup {
  revision: number;
  lookup: SolidScriptFacePlaneLookup<SolidScriptElementEntry>;
  filed: number;
}

/**
 * Held corners and edges of one solid or mesh filed for lookups, with the lists
 * read.
 */
export interface SolidScriptElementHeldLookup {
  revision: number;
  vertices: SolidScriptPointGrid<SolidScriptElementEntry>;
  edges: SolidScriptFacePlaneLookup<SolidScriptElementEntry>;
  lines: SolidScriptLineLookup<SolidScriptElementEntry>;
  lists: SolidScriptElementEntry[][];
  filed: number[];
}
