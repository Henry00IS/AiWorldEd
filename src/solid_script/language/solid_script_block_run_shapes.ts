import * as THREE from 'three';
import { solidScriptExtrude } from './solid_script_extrude.js';
import { solidScriptHullShapes } from './solid_script_hull.js';
import { solidScriptMachineGatherWhile } from './solid_script_machine_gather.js';
import { solidScriptShapeTransform } from './solid_script_reshape.js';
import { solidScriptShapeUvAnchored } from './solid_script_uvs.js';
import { solidScriptMeshChecked, solidScriptMeshTransform } from './solid_script_mesh.js';
import { SolidScriptScope } from './solid_script_scope.js';
import { solidScriptModeApply } from './solid_script_mode.js';
import { solidScriptPathFlat, solidScriptPathLoopOpen } from './solid_script_path_flat.js';
import { solidScriptPathStraight } from './solid_script_path_model.js';
import { solidScriptBodyHull } from './solid_script_body.js';
import { solidScriptShapeJoin, solidScriptShapeNamed } from './solid_script_shape.js';
import {
  type SolidScriptBlockRun,
  type SolidScriptGathering,
  type SolidScriptMachineCommand,
} from './solid_script_machine_types.js';
import { SolidScriptBlockRunValues } from './solid_script_block_run_values.js';

/**
 * Run view members that build solids, paths, hulls, extrusions and meshes for a
 * running line.
 */
export abstract class SolidScriptBlockRunShapes<
  Command extends SolidScriptMachineCommand,
> extends SolidScriptBlockRunValues<Command> {
  /** The solid member of the run view; see SolidScriptBlockRun. */
  readonly solid: SolidScriptBlockRun['solid'] = (body, faceUvs) => this.solidBuilt(() => body, faceUvs);

  /** The solid from points member of the run view; see SolidScriptBlockRun. */
  readonly solidFromPoints: SolidScriptBlockRun['solidFromPoints'] = (points) =>
    this.solidBuilt(() => solidScriptBodyHull(points, this.labelOf()));

  /** The path flat member of the run view; see SolidScriptBlockRun. */
  readonly pathFlat: SolidScriptBlockRun['pathFlat'] = this.drawn;

  /** The path write member of the run view; see SolidScriptBlockRun. */
  readonly pathWrite: SolidScriptBlockRun['pathWrite'] = (given, closed) => {
    const points = closed ? solidScriptPathLoopOpen(given) : given;
    if (this.state.context.planar) {
      if (!closed)
        throw new Error(
          'Linear Extrude, Rotate Extrude and Offset fill closed paths, and this Path is open; turn on Closed',
        );
      return this.drawn(solidScriptPathFlat(points));
    }
    return this.pathCreated(
      points.map((point) => point.toArray()),
      closed,
    );
  };

  /** The paths make member of the run view; see SolidScriptBlockRun. */
  readonly pathsMake: SolidScriptBlockRun['pathsMake'] = (paths) =>
    paths.map((path) =>
      this.state.machine.paths.created(
        solidScriptPathStraight(
          path.points.map((point) => point.toArray()),
          path.closed,
        ),
        this.labelOf(),
      ),
    );

  /** The transformed member of the run view; see SolidScriptBlockRun. */
  readonly transformed: SolidScriptBlockRun['transformed'] = (matrix) =>
    this.inside({ ...this.state.context, matrix: this.state.context.matrix.clone().multiply(matrix) });

  /** The hulled member of the run view; see SolidScriptBlockRun. */
  readonly hulled: SolidScriptBlockRun['hulled'] = (extra = []) =>
    !this.state.machine.stepTake(this.state.scope)
      ? []
      : this.state.machine.processed.taken(
          this.state.machine.modeRolePlaced(
            solidScriptMachineGatherWhile(this.state.machine.gathering, 'hull', (into) =>
              solidScriptHullShapes(
                this.inside({ ...this.state.context, matrix: new THREE.Matrix4() }),
                [...into.points, ...extra],
                this.labelOf(),
                this.state.context.planar,
              ).map((shape) =>
                solidScriptShapeTransform(solidScriptShapeUvAnchored(shape, this.boxMin()), this.state.context.matrix),
              ),
            ).map((shape) => solidScriptModeApply(shape, this.modeOf())),
          ),
        );

  /** The extruded member of the run view; see SolidScriptBlockRun. */
  readonly extruded: SolidScriptBlockRun['extruded'] = (fields) => {
    if (this.state.context.planar) throw new Error('Linear Extrude cannot be inside another Linear Extrude');
    const flat = solidScriptShapeJoin(this.inside({ matrix: new THREE.Matrix4(), planar: true }), this.labelOf());
    if (!flat) return [];
    const extruded = solidScriptExtrude(flat, fields, new THREE.Matrix4());
    return this.state.machine.processed.taken(
      this.state.machine.modeRolePlaced([
        solidScriptModeApply(
          solidScriptShapeNamed(
            solidScriptShapeTransform(solidScriptShapeUvAnchored(extruded, this.boxMin()), this.state.context.matrix),
            this.ownName(),
          ),
          this.modeOf(),
        ),
      ]),
    );
  };

  /** The framed member of the run view; see SolidScriptBlockRun. */
  readonly framed: SolidScriptBlockRun['framed'] = (matrix) => this.inside({ ...this.state.context, matrix });

  /** The framed choice member of the run view; see SolidScriptBlockRun. */
  readonly framedChoice: SolidScriptBlockRun['framedChoice'] = (matrix, choice) => {
    const options = this.node.children.filter((child) => child.command.builds || child.command.nesting === 'open');
    const picked = options[((choice % options.length) + options.length) % options.length];
    if (!picked) return [];
    return this.state.machine.linesRun(
      [picked],
      this.state.scope,
      { ...this.state.context, matrix },
      new SolidScriptScope(this.state.scope),
    );
  };

  /** The adopted member of the run view; see SolidScriptBlockRun. */
  readonly adopted: SolidScriptBlockRun['adopted'] = (shapes) =>
    this.state.machine.processed.taken(shapes.filter(() => this.state.machine.stepTake(this.state.scope)));

  /** The gathered member of the run view; see SolidScriptBlockRun. */
  readonly gathered: SolidScriptBlockRun['gathered'] = (what) => {
    const into: SolidScriptGathering = { kind: what, points: [], uvs: [], faces: [] };
    this.state.machine.gathering.push(into);
    try {
      if (this.node.children.length > 0)
        this.state.machine.linesRun(this.node.children, this.state.scope, {
          matrix: new THREE.Matrix4(),
          planar: this.state.context.planar,
        });
    } finally {
      this.state.machine.gathering.pop();
    }
    return into;
  };

  /** The local member of the run view; see SolidScriptBlockRun. */
  readonly local: SolidScriptBlockRun['local'] = (planar) =>
    this.state.machine.shapesLatest(this.inside({ matrix: new THREE.Matrix4(), planar }));

  /** The placed member of the run view; see SolidScriptBlockRun. */
  readonly placed: SolidScriptBlockRun['placed'] = (shapes) =>
    this.state.machine.modeRolePlaced(
      shapes
        .map((shape) =>
          solidScriptShapeTransform(solidScriptShapeUvAnchored(shape, this.boxMin()), this.state.context.matrix),
        )
        .map((shape) => solidScriptModeApply(shape, this.modeOf())),
    );

  /** The point member of the run view; see SolidScriptBlockRun. */
  readonly point: SolidScriptBlockRun['point'] = (position, uv) => {
    const into = this.state.machine.gathering[this.state.machine.gathering.length - 1];
    if (!into)
      throw new Error(
        `a ${this.node.command.label} belongs between a Polyhedron, Polygon, Hull or Mesh line and its End`,
      );
    if (this.node.command.id === 'vertex' && into.kind !== 'mesh')
      throw new Error('a Vertex belongs in a Mesh; use Point lines in a Polyhedron or Polygon');
    if (this.node.command.id !== 'vertex' && into.kind === 'mesh')
      throw new Error('a Mesh takes Vertex lines; Point lines belong in a Polyhedron or Polygon');
    into.points.push(position.clone().applyMatrix4(this.state.context.matrix));
    into.uvs.push(uv);
    return [];
  };

  /** The face member of the run view; see SolidScriptBlockRun. */
  readonly face: SolidScriptBlockRun['face'] = (corners) => {
    const into = this.state.machine.gathering[this.state.machine.gathering.length - 1];
    if (into?.kind !== 'mesh') throw new Error('a Face belongs between a Mesh line and its End');
    into.faces.push([...corners]);
    return [];
  };

  /** The mesh member of the run view; see SolidScriptBlockRun. */
  readonly mesh: SolidScriptBlockRun['mesh'] = (mesh) => {
    this.state.machine.gatherCheck(this.node);
    this.state.machine.flatCheck(this.node, this.state.context, false);
    if (!this.state.machine.stepTake(this.state.scope)) return [];
    return this.state.machine.processed.taken([
      solidScriptMeshChecked(solidScriptMeshTransform({ ...mesh, label: this.labelOf() }, this.state.context.matrix)),
    ]);
  };
}
