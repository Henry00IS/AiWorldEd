import * as THREE from 'three';
import { type SolidScriptResource } from '@/solid_script/document/solid_script_resource.js';
import { SolidScriptResourceValues } from './solid_script_resource_value.js';
import { solidScriptInputBrushName } from './solid_script_system.js';
import { solidScriptUseFaceUvs } from './solid_script_uvs.js';
import { solidScriptShapePruned } from './solid_script_shape_gone.js';
import { SOLID_SCRIPT_MODE_DEFAULT, type SolidScriptMode } from './solid_script_mode.js';
import { solidScriptModeRoleOfUse, solidScriptModeRoleRemember } from './solid_script_mode_role.js';
import { type SolidScriptGeometryLeaf } from './solid_script_geometry.js';
import { SolidScriptOutputProcessed } from './solid_script_output_processed.js';
import {
  solidScriptShapeMapLeaves,
  type SolidScriptShape,
  type SolidScriptShapeSolid,
  solidScriptLeafRewritten,
} from './solid_script_shape.js';
import { type SolidScriptValue } from './solid_script_value.js';
import { SolidScriptMachineCalls } from './solid_script_machine_calls.js';
import { type SolidScriptMachineCommand } from './solid_script_machine_types.js';

/**
 * Machine layer that keeps the received brushes, the script's resources and the
 * latest version of every solid or mesh after later writes, and tracks the
 * Group or Part depth that decides the Mode new shapes inherit.
 */
export abstract class SolidScriptMachineLeaves<
  Command extends SolidScriptMachineCommand,
> extends SolidScriptMachineCalls<Command> {
  readonly processed = new SolidScriptOutputProcessed();
  /** True once a line has read the received brushes, not only the debugger. */
  protected incomingUsed = false;
  /** True while system lists are being copied for the debugger. */
  protected capturingSystem = false;
  /**
   * Received brushes as they arrived, made on first use, and kept after Input
   * Brushes.
   */
  protected incoming: SolidScriptGeometryLeaf[] | null = null;
  /** Received brushes, made on first use, until Input Objects builds them. */
  received: SolidScriptGeometryLeaf[] | null = null;
  /** What each swapped solid or mesh became. */
  private readonly leafSwaps = new Map<SolidScriptGeometryLeaf, SolidScriptGeometryLeaf>();
  /** Paths of the run: written by Path lines, or drawn for a block to fill. */
  private resources = new SolidScriptResourceValues([], (path, name) => this.paths.created(path, name));
  /** How many Group or Part blocks are around the running line. */
  private groupDepth = 0;

  /**
   * Gives the run the resources of its script.
   *
   * @param resources Resources.
   * @returns This machine.
   */
  resourcesUse(resources: readonly SolidScriptResource[]): this {
    this.resources = new SolidScriptResourceValues(resources, (path, name) => this.paths.created(path, name));
    return this;
  }

  /**
   * Reads a resource of the script.
   *
   * @param name Name after $Resources.
   * @returns The run's copy.
   */
  protected override resourceRead(name: string): SolidScriptValue {
    return this.resources.value(name);
  }

  /**
   * Reads a resource of the script for a line, such as an Input whose Default
   * picks one.
   *
   * @param name Name after $Resources.
   * @returns The run's copy.
   */
  resourceValue(name: string): SolidScriptValue {
    return this.resourceRead(name);
  }

  /**
   * Lists the brushes a modifier receives, as [$Input.Objects]: those the Input
   * Brushes line built, else the received brushes as they came.
   *
   * @returns Brush elements, none for a generator.
   */
  protected brushesReceived(): SolidScriptValue[] {
    if (!this.capturingSystem) this.incomingUsed = true;
    if (this.received) return this.received.map((leaf) => this.elements.brush(leaf));
    this.incoming ??= this.incomingSolids();
    this.received = this.incoming;
    return this.incoming.map((leaf) => this.elements.brush(leaf));
  }

  /**
   * Builds the received solids as they arrived, with each brush's scene Mode.
   *
   * @returns Solids, none for a generator.
   */
  private incomingSolids(): SolidScriptGeometryLeaf[] {
    const use = this.system.use;
    return (use?.solids ?? []).map((solid, index) => {
      const mode = use?.modes?.[index];
      const faceUvs = solidScriptUseFaceUvs(use?.textures?.[index]);
      const leaf: SolidScriptGeometryLeaf = {
        kind: 'solid',
        label: solidScriptInputBrushName(index),
        points: solid.corners.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        faces: solid.faces.map((loop) => [...loop]),
        ...(mode ? { mode } : {}),
        ...(faceUvs ? { faceUvs } : {}),
      };
      this.elements.modeRoleSet(leaf, mode ?? SOLID_SCRIPT_MODE_DEFAULT);
      return leaf;
    });
  }

  /** Latest incoming solids or meshes, after Clip and other writes. */
  receivedLatest(): SolidScriptGeometryLeaf[] {
    this.brushesReceived();
    return (this.incoming ?? []).map((leaf) => this.leafLatestOf(leaf));
  }

  /**
   * Latest Mode of each received brush, including Set after Input Objects.
   *
   * @returns Mode of each received brush, or unset when that brush has none.
   */
  receivedModes(): readonly SolidScriptShapeSolid['mode'][] {
    this.brushesReceived();
    return (this.received ?? []).map((leaf) => {
      const latest = this.leafLatestOf(leaf);
      return latest.kind === 'solid' ? latest.mode : undefined;
    });
  }

  /**
   * Returns what a solid or mesh became after the swaps since it was read.
   *
   * @param leaf Solid or mesh.
   * @returns Latest version.
   */
  protected leafSwapsLatest(leaf: SolidScriptGeometryLeaf): SolidScriptGeometryLeaf {
    let latest = leaf;
    for (let next = this.leafSwaps.get(latest); next; next = this.leafSwaps.get(latest)) latest = next;
    return latest;
  }

  /**
   * Returns what a solid or mesh became after the swaps since it was read,
   * including the edited copy of an Into tool.
   *
   * @param leaf Solid or mesh.
   * @returns Latest version.
   */
  leafLatestOf(leaf: SolidScriptGeometryLeaf): SolidScriptGeometryLeaf {
    let latest = this.leafSwapsLatest(leaf);
    for (;;) {
      const next = this.toolCopy.of(latest);
      if (!next) return this.leafSwapsLatest(latest);
      latest = next;
    }
  }

  /**
   * Returns what a solid or mesh became after later writes.
   *
   * @param leaf Solid or mesh.
   * @returns Latest version.
   */
  protected leafLatest(leaf: SolidScriptGeometryLeaf): SolidScriptGeometryLeaf {
    return this.leafLatestOf(leaf);
  }

  /**
   * Shapes with each solid or mesh replaced by the version later writes left,
   * and the deleted ones left out.
   *
   * @param shapes Shapes as they were first stored.
   * @returns Shapes carrying the latest leaves.
   */
  shapesLatest(shapes: readonly SolidScriptShape[]): SolidScriptShape[] {
    return shapes.flatMap(
      (shape) =>
        solidScriptShapePruned(
          solidScriptShapeMapLeaves(shape, (leaf) => (leaf.kind === 'polygon' ? leaf : this.leafLatestOf(leaf))),
        ) ?? [],
    );
  }

  /**
   * Records a later version of a solid or mesh so later reads and the result
   * use it.
   *
   * @param leaf Solid or mesh to replace.
   * @param found Replacement.
   */
  leafRewrite(leaf: SolidScriptGeometryLeaf, found: SolidScriptGeometryLeaf): void {
    const by = solidScriptLeafRewritten(leaf, found);
    this.elements.modeRoleCopy(leaf, by);
    this.builtFrames.copy(leaf, by);
    if (this.toolCopy.take(leaf, by)) {
      this.processed.note(by);
      return;
    }
    this.elements.brushRemember(leaf, by);
    this.leafSwaps.set(leaf, by);
    this.elements.follow(leaf, by);
    this.partLeavesRewrite(leaf, by);
  }

  /** Marks that a Group or Part now wraps the running lines. */
  groupEnter(): void {
    this.groupDepth += 1;
  }

  /** Marks that a Group or Part around the running lines has closed. */
  groupLeave(): void {
    this.groupDepth -= 1;
  }

  /**
   * Records the inherited Mode and the blocks of newly placed shapes and
   * returns them.
   *
   * @param shapes Shapes just created or stamped.
   * @returns The same shapes.
   */
  modeRolePlaced(shapes: SolidScriptShape[]): SolidScriptShape[] {
    this.builtFrames.record(shapes);
    solidScriptModeRoleRemember(shapes, this.modeRoleCurrent(), (leaf, role) => this.elements.modeRoleSet(leaf, role));
    return shapes;
  }

  /**
   * Insertion Mode a solid inherits at the current depth: Additive inside a
   * Group or Part, otherwise the run's insertion Mode.
   *
   * @returns Inherited Mode.
   */
  protected modeRoleCurrent(): SolidScriptMode {
    return this.groupDepth > 0 ? SOLID_SCRIPT_MODE_DEFAULT : solidScriptModeRoleOfUse(this.system.use);
  }
}
