import * as THREE from 'three';
import { solidScriptEachUses } from './solid_script_each_uses.js';
import { type SolidScriptBlockNode } from './solid_script_block_tree.js';
import { solidScriptFieldAsTyped } from './solid_script_field.js';
import { type SolidScriptPoint2 } from './solid_script_polygon.js';
import { solidScriptShapeTransform } from './solid_script_reshape.js';
import { solidScriptSolidUvAnchored } from './solid_script_uvs.js';
import { SolidScriptScope } from './solid_script_scope.js';
import { solidScriptScopeIdBind } from './solid_script_scope_element.js';
import { solidScriptSolidMade } from './solid_script_mode.js';
import {
  solidScriptLineFieldOf,
  solidScriptLineFields,
  solidScriptRunsKnown,
  type SolidScriptBlockRuns,
  type SolidScriptLineField,
  type SolidScriptLineState,
  type SolidScriptRunBuild,
} from './solid_script_machine_runs.js';
import { solidScriptPathFlatPoint } from './solid_script_paths.js';
import { solidScriptPathStraight } from './solid_script_path_model.js';
import { type SolidScriptBody } from './solid_script_body.js';
import {
  solidScriptShapeJoin,
  type SolidScriptFaceUv,
  type SolidScriptShape,
  SOLID_SCRIPT_SHAPE_NAME_KEY,
  solidScriptShapePolygon,
} from './solid_script_shape.js';
import { solidScriptValueText, type SolidScriptValue } from './solid_script_value.js';
import type {
  SolidScriptBlockRun,
  SolidScriptContext,
  SolidScriptMachineCommand,
} from './solid_script_machine_types.js';

/**
 * Shared state and helpers of the run view of one line: field reading, the
 * nested lines and the shape builders the members of the run view share.
 */
export abstract class SolidScriptBlockRunBase<Command extends SolidScriptMachineCommand> {
  /** True when the line has a Name field. */
  protected readonly named: boolean;
  /** Fields of the line read so far, by key. */
  protected readonly lineFields: Map<string, SolidScriptLineField>;
  /** Field labels by key. */
  protected readonly labels: Map<string, string>;
  /** Keys of the fields that are evaluated rather than taken as typed. */
  protected readonly evaluated: string[];
  /** Fields that read no per-item value, worked out once for all items. */
  protected readonly once = new Map<string, SolidScriptValue>();
  /** Kept run views of the nested lines. */
  protected kept: SolidScriptBlockRuns | undefined;
  /** Scope reused for the per-item variables of one field read after another. */
  private itemScope: SolidScriptScope | null = null;
  /** True while a field read uses the reused scope. */
  private itemScopeBusy = false;
  /** Builds the run view of a nested line. */
  protected abstract readonly lineBuild: SolidScriptRunBuild;
  /** The whole run view of the line, handed to machine calls that read it back. */
  protected abstract readonly runView: SolidScriptBlockRun;

  /**
   * Reads what every member of the run view of the line shares.
   *
   * @param node Line.
   * @param state Scope and context of the run, changed before every run.
   */
  constructor(
    protected readonly node: SolidScriptBlockNode<Command>,
    protected readonly state: SolidScriptLineState,
  ) {
    this.named = node.command.parameters.some((field) => field.key === SOLID_SCRIPT_SHAPE_NAME_KEY);
    this.lineFields = solidScriptLineFields(node);
    this.labels = new Map(node.command.parameters.map((field) => [field.key, field.label]));
    this.evaluated = node.command.parameters
      .filter((field) => !solidScriptFieldAsTyped(field))
      .map((field) => field.key);
  }

  /** The name typed in the line, or empty when the line has no Name field. */
  protected readonly ownName = (): string =>
    this.named ? solidScriptValueText(this.value(SOLID_SCRIPT_SHAPE_NAME_KEY)).trim() : '';
  /** The label shapes of the line get: its name, its part or its block id. */
  protected readonly labelOf = (): string => this.ownName() || this.state.scope.partName || this.node.command.id;
  /** The kept run views of the nested lines, made on first use. */
  protected readonly children = (): SolidScriptBlockRuns =>
    (this.kept ??= solidScriptRunsKnown(this.node.children, this.lineBuild));
  /** Runs the nested lines in a new scope with the given context. */
  protected readonly inside = (into: SolidScriptContext): SolidScriptShape[] => {
    if (this.node.children.length === 0) return [];
    return this.state.machine.linesRun(
      this.node.children,
      this.state.scope,
      into,
      new SolidScriptScope(this.state.scope),
      this.children(),
    );
  };
  /** Evaluates one field of the line. */
  readonly value = (key: string): SolidScriptValue =>
    this.state.machine.fieldValue(this.lineFields, this.node, key, this.state.scope);
  /**
   * Evaluates one field with extra per-item variables; fields that read no
   * per-item value are worked out once for all items.
   */
  readonly valueWith = (key: string, variables: Readonly<Record<string, SolidScriptValue>>): SolidScriptValue => {
    const uses = solidScriptEachUses(solidScriptLineFieldOf(this.lineFields, this.node, key).text);
    if (uses.size === 0) {
      if (!this.once.has(key)) this.once.set(key, this.value(key));
      return this.once.get(key) as SolidScriptValue;
    }
    const inner = this.itemScopeOpen();
    try {
      for (const name in variables) inner.variableDefine(this.state.machine.nameKey(name), variables[name]);
      if (uses.has('$id')) solidScriptScopeIdBind(inner, this.state.machine.elements);
      return this.state.machine.fieldValue(this.lineFields, this.node, key, inner);
    } finally {
      this.itemScopeClose(inner);
    }
  };

  /**
   * A scope for the per-item variables of one field read: the kept one, empty,
   * while it is free and still sits in the scope the line runs in, or a new one
   * when a read inside a read needs its own.
   *
   * @returns Empty scope inside the line's scope.
   */
  private itemScopeOpen(): SolidScriptScope {
    if (this.itemScopeBusy) return new SolidScriptScope(this.state.scope);
    if (this.itemScope?.parent !== this.state.scope) this.itemScope = new SolidScriptScope(this.state.scope);
    this.itemScopeBusy = true;
    return this.itemScope;
  }

  /**
   * Frees the kept scope after a field read and forgets its variables, so no
   * item's values stay held.
   *
   * @param inner Scope the read used.
   */
  private itemScopeClose(inner: SolidScriptScope): void {
    if (inner !== this.itemScope) return;
    inner.variablesClear();
    this.itemScopeBusy = false;
  }

  /** The values of the line with its mode read, also when the mode is a formula. */
  protected readonly modeOf = (): Readonly<Record<string, string>> => {
    if (!this.node.command.parameters.some((field) => field.key === 'mode')) return this.node.values;
    const stored = (this.node.values['mode'] ?? '').trim();
    if (stored === '') return { ...this.node.values, mode: '' };
    const mode = stored.includes('[') ? solidScriptValueText(this.value('mode')) : stored;
    return { ...this.node.values, mode };
  };
  /** The variable name typed in the Into field, without brackets. */
  protected readonly intoName = (): string =>
    this.node.command
      .valueText(this.node.values, 'into')
      .trim()
      .replace(/^\[(.*)\]$/s, '$1');
  /** Stores a path made of the given points in the Into variable. */
  protected readonly pathCreated = (points: number[][], closed: boolean): SolidScriptShape[] => {
    if (!this.state.machine.stepTake(this.state.scope)) return [];
    const moved = points.map((point) => new THREE.Vector3(...point).applyMatrix4(this.state.context.matrix).toArray());
    this.state.machine.variableSet(
      this.state.scope,
      this.intoName(),
      this.state.machine.paths.created(solidScriptPathStraight(moved, closed), this.labelOf()),
    );
    return [];
  };
  /**
   * Draws a flat outline, or stores it as a path when the line writes Into
   * outside a flat context.
   */
  protected readonly drawn = (points: readonly SolidScriptPoint2[]): SolidScriptShape[] => {
    this.state.machine.gatherCheck(this.node);
    if (!this.state.context.planar && this.intoName() !== '')
      return this.pathCreated(points.map(solidScriptPathFlatPoint), true);
    this.state.machine.flatCheck(this.node, this.state.context, true);
    if (!this.state.machine.stepTake(this.state.scope)) return [];
    const moved = points.map(([x, y]): SolidScriptPoint2 => {
      const point = new THREE.Vector3(x, y, 0).applyMatrix4(this.state.context.matrix);
      return [point.x, point.y];
    });
    const outline = solidScriptShapePolygon(moved, this.labelOf());
    const into = this.intoName();
    if (into !== '') this.state.machine.variableSet(this.state.scope, into, this.state.machine.paths.element(outline));
    return [outline];
  };
  /**
   * Runs the nested lines once per round. Later rounds can Select and Move
   * brushes earlier rounds already built; [$Selected.*] is not copied, it
   * carries from round to round and stays after.
   */
  protected readonly looped = (start: (index: number, inner: SolidScriptScope) => boolean): SolidScriptShape[] => {
    const shapes: SolidScriptShape[] = [];
    this.state.machine.builtStack.push(shapes);
    try {
      this.state.machine.loops.rounds(
        (index) => this.loopRound(index, start, shapes),
        () => this.state.machine.halted(),
      );
    } finally {
      this.state.machine.builtStack.pop();
    }
    const joined = solidScriptShapeJoin(shapes, this.labelOf());
    return joined ? [joined] : [];
  };
  /**
   * Runs one round of a loop: starts it, then runs the nested lines in the
   * round's own scope.
   *
   * @param index Round number from 0.
   * @param start Sets up the round's scope; false ends the loop.
   * @param shapes Collects the shapes the rounds build.
   * @returns False when the loop ends.
   */
  protected loopRound(
    index: number,
    start: (index: number, inner: SolidScriptScope) => boolean,
    shapes: SolidScriptShape[],
  ): boolean {
    const inner = new SolidScriptScope(this.state.scope);
    if (!start(index, inner)) return false;
    this.state.machine.workTake();
    if (this.node.children.length === 0) return true;
    const built = this.state.machine.linesRun(this.node.children, inner, this.state.context, inner, this.children());
    for (const shape of built) shapes.push(shape);
    return true;
  }
  /** The Box.Min system value the UVs are anchored to. */
  protected readonly boxMin = () => this.state.machine.system.get('Box.Min');
  /** Builds a solid from a body, places it and hands it to the output. */
  protected readonly solidBuilt = (body: () => SolidScriptBody, faceUvs?: SolidScriptFaceUv[]): SolidScriptShape[] => {
    this.state.machine.gatherCheck(this.node);
    this.state.machine.flatCheck(this.node, this.state.context, false);
    if (!this.state.machine.stepTake(this.state.scope)) return [];
    const made = solidScriptSolidUvAnchored(solidScriptSolidMade(this.labelOf(), body(), this.modeOf()), this.boxMin());
    return this.state.machine.processed.taken(
      this.state.machine.modeRolePlaced([
        solidScriptShapeTransform(faceUvs ? { ...made, faceUvs } : made, this.state.context.matrix),
      ]),
    );
  };
}
