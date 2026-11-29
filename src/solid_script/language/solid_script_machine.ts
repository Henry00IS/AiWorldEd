import type { SolidScriptWidget } from './solid_script_widget.js';
import { solidScriptShapesNotConvex } from './solid_script_solid_validate.js';
import { type SolidScriptSystemReader } from './solid_script_system.js';
import { solidScriptKindAccepted, solidScriptKindMismatch, solidScriptKindOf } from './solid_script_kinds.js';
import * as THREE from 'three';
import { SolidScriptBlockRunFlow } from './solid_script_block_run_flow.js';
import { SolidScriptMachineLeaves } from './solid_script_machine_leaves.js';
import { solidScriptMistakeHinted } from './solid_script_field_mistakes.js';

import type { SolidScriptBlockNode } from './solid_script_block_tree.js';
import { solidScriptFailure, solidScriptFailureKeep } from './solid_script_error.js';
import { solidScriptFieldList, solidScriptFieldSplit } from './solid_script_field.js';

import { solidScriptMachineFlatCheck, solidScriptMachineGatherCheck } from './solid_script_machine_gather.js';

import { solidScriptNameKey } from './solid_script_name_key.js';

import { SolidScriptScope } from './solid_script_scope.js';
import { solidScriptIntoAssigned } from './solid_script_into_assigned.js';
import { solidScriptIntoCopyName } from './solid_script_into.js';

import {
  solidScriptLineFieldOf,
  solidScriptLinesPassInput,
  solidScriptRunKnown,
  solidScriptRunMake,
  solidScriptRunsKnown,
  type SolidScriptLineField,
  type SolidScriptLineRun,
} from './solid_script_machine_runs.js';
import { solidScriptGeometryLeaves } from './solid_script_geometry.js';

import { solidScriptGeneratorPiecesCacheClear } from './solid_script_generator_pieces.js';
import {
  type SolidScriptShape,
  type SolidScriptShapePolygon,
  solidScriptShapeLeavesPositive,
  solidScriptShapesNamed,
} from './solid_script_shape.js';
import { SolidScriptElement, solidScriptValueText, type SolidScriptValue } from './solid_script_value.js';
import { SOLID_SCRIPT_HANDLERS } from './solid_script_machine_calls.js';
import type {
  SolidScriptBreak,
  SolidScriptBreakpoints,
  SolidScriptContext,
  SolidScriptEvent,
  SolidScriptFrameView,
  SolidScriptGathering,
  SolidScriptHandled,
  SolidScriptFrame,
  SolidScriptLineProfile,
  SolidScriptLineSeen,
  SolidScriptMachineCommand,
  SolidScriptMachineField,
  SolidScriptRun,
  SolidScriptVariable,
  SolidScriptWarning,
} from './solid_script_machine_types.js';
import { SOLID_SCRIPT_SYSTEM_CATALOG } from './solid_script_system_names.js';
import {
  SOLID_SCRIPT_LOCAL_PREFIX,
  solidScriptPersistentRead,
  solidScriptVariableView,
} from './solid_script_machine_variables.js';
import { SOLID_SCRIPT_LIMITS, SOLID_SCRIPT_WORK_LIMIT, solidScriptLimitCount } from './solid_script_limits.js';

/**
 * Most steps of work one run may take: lines, loop rounds and function calls.
 * Counting work instead of time keeps every machine of a room in step. The cap
 * lives in the shared limits table.
 */
export { SOLID_SCRIPT_WORK_LIMIT } from './solid_script_limits.js';

/**
 * Most variable values a profiling run keeps for what each line saw before it
 * ran; past it, a line that runs again keeps nothing, so a long loop does not
 * slow the run down.
 */
export const SOLID_SCRIPT_SEEN_LIMIT = 250_000;

/**
 * Runs the lines of a script directly, one block after the other. A machine
 * runs one script once: every run makes a new machine, so no variable, counter,
 * part or mistake carries over to the next run or another generator.
 */
export class SolidScriptMachine<Command extends SolidScriptMachineCommand> extends SolidScriptMachineLeaves<Command> {
  readonly messages: string[] = [];
  /** Widgets the lines asked for, in run order. */
  readonly widgets: SolidScriptWidget[] = [];
  /**
   * System lists such as [$Selected.Faces] where the run paused or reached its
   * step limit, or null to read them where the run ends.
   */
  private systemSeen: SolidScriptVariable[] | null = null;
  /**
   * 1-based lines that ran up to the last step within the limit, when
   * profiling.
   */
  private passedSeen: number[] | null = null;
  /** True from the last step within the limit until its line finishes. */
  private systemPending = false;
  /** The stack as it was at the watched step. */
  private stackSeen: SolidScriptFrameView[] = [];
  readonly notices: string[] = [];
  private solids = 0;
  private work = 0;
  private used = false;
  private readonly breaks: SolidScriptBreak[] = [];
  /**
   * Points being gathered by the Polyhedron or Polygon blocks around the
   * running line, innermost last.
   */
  readonly gathering: SolidScriptGathering[] = [];
  /** True from a Stop Script line until the run or event ends. */
  stopping = false;
  private watched: SolidScriptScope | null = null;
  /**
   * Variables of the last step within the step limit as they were then, since
   * the run goes on past it; null to read the watched scope where the run
   * ends.
   */
  private watchedValues: Map<string, SolidScriptValue> | null = null;
  /** Count and time of each line, when profiling. */
  private readonly profile = new Map<number, SolidScriptLineProfile>();
  /** Lines being timed now, so a line that calls itself is timed once. */
  private readonly profiled = new Set<number>();
  /**
   * Variables and running frames with their own variables just before each
   * 1-based line last ran, when profiling, turned into text when the run ends;
   * null for a line that ran again once too many values were kept.
   */
  private readonly lineSeen = new Map<
    number,
    {
      variables: Map<string, SolidScriptValue>;
      stack: { frame: SolidScriptFrame; locals: Map<string, SolidScriptValue> }[];
    } | null
  >();
  /** Values kept in lineSeen so far, up to SOLID_SCRIPT_SEEN_LIMIT. */
  private lineSeenValues = 0;

  /**
   * Creates a machine.
   *
   * @param stepLimit Shapes to build; later shapes are only counted.
   * @param breakpoints Lines to record or pause at, or null.
   * @param inputs Inspector values of the script's Input lines, by name.
   * @param system Built-in values.
   * @param profiling True to count and time every line.
   */
  constructor(
    private readonly stepLimit = Number.POSITIVE_INFINITY,
    private readonly breakpoints: SolidScriptBreakpoints | null = null,
    inputs: Readonly<Record<string, string>> = {},
    system: SolidScriptSystemReader = { get: () => undefined },
    private readonly profiling = false,
    persistentStored: unknown = {},
  ) {
    super(inputs, system, persistentStored);
  }

  /**
   * Reads the Of field of a line as one flat list of values: brushes, faces,
   * edges or corners, with Name tags read as the brushes that have them, and
   * commas typed in the field separating several names or values.
   *
   * @param node Line.
   * @param value Reads a field of the line.
   * @returns Values, or null when the line has no Of or it is empty.
   */
  ofRead(
    node: SolidScriptBlockNode<Command>,
    value: (key: string) => SolidScriptValue,
    read: (item: string) => SolidScriptValue,
  ): SolidScriptValue[] | null {
    const field = node.command.parameters.find((parameter) => parameter.key === 'of');
    const text = (node.values['of'] ?? '').trim();
    if (!field || text === '') return null;
    const flat = (entry: SolidScriptValue): SolidScriptValue[] =>
      Array.isArray(entry) && solidScriptKindOf(entry) !== 'Vector' ? entry.flatMap(flat) : [entry];
    const given = solidScriptFieldSplit(text, ',').length > 1 ? solidScriptFieldList(text, read) : value('of');
    return flat(given).flatMap((entry) => this.ofEntry(field, entry));
  }

  /**
   * Reads one value of an Of field: an element as it is, a value that is not
   * text as it is, a name as the brushes, or else the flat outlines, that have
   * it, and any other kind stops with what the field takes.
   *
   * @param field The Of field, with the kinds it accepts.
   * @param entry Value.
   * @returns Elements.
   */
  private ofEntry(field: SolidScriptMachineField, entry: SolidScriptValue): SolidScriptValue[] {
    const kind = solidScriptKindOf(entry);
    if (!solidScriptKindAccepted(field.accepts, kind))
      throw new Error(`${solidScriptKindMismatch(field.label, field.accepts, kind)}: ${solidScriptValueText(entry)}`);
    if (entry instanceof SolidScriptElement) return [entry];
    if (kind !== 'Text') return [entry];
    const name = solidScriptValueText(entry).trim();
    if (name === '') return [];
    this.brushesReceived();
    const built = [
      ...this.shapesLatest(this.builtStack.flat()),
      ...(this.received ?? []).map((leaf) => this.leafLatestOf(leaf)),
    ];
    const named = solidScriptShapesNamed(built, name);
    // Open outlines win where the line takes them: inside an extrude, a Name
    // means the outline being drawn, not a finished brush that kept the Name.
    if (field.paths === true && this.outlinesOf(named).length > 0) return this.ofOutlines(field, name, named);
    const leaves = solidScriptGeometryLeaves(named);
    if (leaves.length > 0) return leaves.map((leaf) => this.elements.brush(leaf));
    return this.ofOutlines(field, name, named);
  }

  /**
   * Lists the flat outlines among shapes.
   *
   * @param shapes Shapes.
   * @returns Outlines.
   */
  private outlinesOf(shapes: readonly SolidScriptShape[]): SolidScriptShapePolygon[] {
    return shapes
      .flatMap(solidScriptShapeLeavesPositive)
      .filter((leaf): leaf is SolidScriptShapePolygon => leaf.kind === 'polygon');
  }

  /**
   * Reads the flat outlines among the shapes with a Name, as an Of field gets
   * them.
   *
   * @param field The Of field, which tells whether it takes outlines.
   * @param name Name.
   * @param named Shapes with that Name.
   * @returns Outline elements.
   */
  private ofOutlines(
    field: SolidScriptMachineField,
    name: string,
    named: readonly SolidScriptShape[],
  ): SolidScriptValue[] {
    const outlines = this.outlinesOf(named);
    if (outlines.length === 0) throw new Error(`No object or path above is named "${name}"; give one a Name first`);
    if (field.paths !== true) throw new Error(`"${name}" is a Path, and this line works on objects`);
    return outlines.map((outline) => this.paths.element(outline));
  }

  /**
   * Name in a line's copy-style Into field, or empty when the result stays in
   * the current output. Label-style fields are ignored.
   *
   * @param node Line and command.
   * @returns Variable name, or empty.
   */
  private intoName(node: SolidScriptBlockNode<Command>): string {
    return solidScriptIntoCopyName(node.command.parameters, (key) => node.command.valueText(node.values, key));
  }

  /**
   * Writes what a building block built Into its variable.
   *
   * @param node Line.
   * @param scope Scope of the line.
   * @param shapes What it built.
   */
  private builtNote(
    node: SolidScriptBlockNode<Command>,
    scope: SolidScriptScope,
    shapes: readonly SolidScriptShape[],
  ): void {
    if (this.failure) return;
    const into = this.intoName(node);
    if (into === '') return;
    const brushes = solidScriptGeometryLeaves([...shapes]).map((leaf) => this.elements.brush(leaf));
    this.variableSet(scope, into, solidScriptIntoAssigned(node.command.intoList === true, brushes));
  }

  /**
   * Shapes a line adds to the current output: none when a copy-style Into is
   * set, so the result lives only in that variable until Output places it.
   *
   * @param node Line and command.
   * @param shapes What the line built or edited.
   * @returns Shapes for the current output.
   */
  private intoShapes(node: SolidScriptBlockNode<Command>, shapes: SolidScriptShape[]): SolidScriptShape[] {
    if (shapes.length === 0) return shapes;
    return this.intoName(node) === '' ? shapes : [];
  }

  /**
   * Runs a script once, from the top. Function and event handler blocks are
   * skipped to their End; their lines run when they are called. A Part builds
   * into a variable of the same name and outputs nothing where it stands.
   *
   * @param lines Top-level lines.
   * @returns Shapes, output, steps and the first mistake.
   */
  run(lines: SolidScriptBlockNode<Command>[]): Omit<SolidScriptRun, 'ms'> {
    solidScriptGeneratorPiecesCacheClear();
    this.useOnce();
    this.scriptLines = lines;
    const context = { matrix: new THREE.Matrix4(), planar: false };
    if (this.stepLimit === 0) {
      this.systemSeen = this.systemCapture();
      this.passedSeen = [];
    }
    const shapes = this.shapesLatest(this.linesRun(lines, this.root, context, this.root));
    this.stopping = false;
    const system = this.runSystemEnd(shapes);
    const variables = this.runVariables();
    const warnings = this.runWarnings(lines, shapes);
    if (this.incomingUsed && this.incoming && this.received === this.incoming) this.processed.notes(this.incoming);
    return this.runResult(shapes, system, variables, warnings);
  }

  /**
   * Reads the system lists where the run ended, where the top lines' shapes
   * count as built so far, unless the run already kept them at a pause.
   *
   * @param shapes Shapes of the top lines.
   * @returns System lists.
   */
  private runSystemEnd(shapes: SolidScriptShape[]): SolidScriptVariable[] {
    if (this.systemSeen) return this.systemSeen;
    this.builtStack.push(shapes);
    const system = this.systemCapture();
    this.builtStack.pop();
    return system;
  }

  /**
   * Lists the variables the debugger shows: those of the watched step, then the
   * $Persistent values.
   *
   * @returns Variable views.
   */
  private runVariables(): SolidScriptVariable[] {
    const variables = [...(this.watchedValues ?? this.watched?.variablesVisible() ?? [])].map(([name, value]) =>
      solidScriptVariableView(this.spellings.get(name) ?? name, value),
    );
    variables.push(...this.persistentViews());
    return variables;
  }

  /**
   * Lists the warnings of the run by line, then the warnings about the whole
   * script: building nothing, and solids that are not convex.
   *
   * @param lines Top-level lines.
   * @param shapes Shapes the run built.
   * @returns Warnings.
   */
  private runWarnings(lines: SolidScriptBlockNode<Command>[], shapes: SolidScriptShape[]): SolidScriptWarning[] {
    const warnings: SolidScriptWarning[] = [...this.warnings]
      .sort(([left], [right]) => left - right)
      .map(([line, text]) => ({ line, text }));
    if (this.runBuildsNothing(lines, shapes))
      warnings.push({
        line: null,
        text: 'The script builds no objects; add one such as Cube, or Output a variable.',
      });
    const bent = this.failure || this.paused ? 0 : solidScriptShapesNotConvex(shapes);
    if (bent > 0)
      warnings.push({
        line: null,
        text: `${bent === 1 ? '1 solid is' : `${bent} solids are`} not convex and will not be built; move the corners until every solid is convex, or use Mesh From Solids.`,
      });
    return warnings;
  }

  /**
   * Tells whether a finished generator run built nothing and passes nothing
   * through, which deserves a warning.
   *
   * @param lines Top-level lines.
   * @param shapes Shapes the run built.
   * @returns True when the script builds nothing.
   */
  private runBuildsNothing(lines: SolidScriptBlockNode<Command>[], shapes: SolidScriptShape[]): boolean {
    return (
      !this.failure &&
      !this.paused &&
      shapes.length === 0 &&
      this.system.use?.usage !== 'Modifier' &&
      !solidScriptLinesPassInput(lines)
    );
  }

  /**
   * Gathers what a run hands back.
   *
   * @param shapes Shapes the run built.
   * @param system System lists.
   * @param variables Variable views.
   * @param warnings Warnings.
   * @returns Run result without its time.
   */
  private runResult(
    shapes: SolidScriptShape[],
    system: SolidScriptVariable[],
    variables: SolidScriptVariable[],
    warnings: SolidScriptWarning[],
  ): Omit<SolidScriptRun, 'ms'> {
    return {
      shapes,
      messages: this.messages,
      widgets: this.widgets,
      warnings,
      steps: this.steps,
      variables,
      breaks: this.breaks,
      paused: this.paused,
      stack: this.stackSeen,
      system,
      passed: this.passedSeen ?? [...this.profile.keys()],
      profile: this.profile,
      seen: this.lineSeenViews(),
      processedSolids: this.processed.solids,
      processedMeshes: this.processed.meshes,
      error: this.failure,
    };
  }

  /**
   * Runs the handler blocks of an inspector event instead of the script: a
   * fresh run where only the Input lines and the matching When Input Changes or
   * When Button Pressed blocks run, so values can be checked, clamped with Set
   * Input and explained with Show Message without building anything.
   *
   * @param lines Top-level lines.
   * @param event Event that happened.
   * @returns Changed inputs, messages and the first mistake.
   */
  handle(lines: SolidScriptBlockNode<Command>[], event: SolidScriptEvent): SolidScriptHandled {
    this.useOnce();
    this.scriptLines = lines;
    this.handling = true;
    const context = { matrix: new THREE.Matrix4(), planar: false };
    this.definitionsRegister(lines);
    for (const node of lines) if (node.command.id === 'input') this.lineRun(node, this.root, context);
    const id = SOLID_SCRIPT_HANDLERS[event.kind];
    for (const handler of this.handlers)
      if (handler.command.id === id && handler.command.valueText(handler.values, 'name').trim() === event.name)
        this.handlerRun(handler, context);
    this.failure ??= this.persistentRefresh();
    return {
      inputs: this.inputsChanged,
      persistent: { ...this.persistentChanged },
      removed: [],
      persistentRemoved: [...this.persistentRemoved],
      notices: this.notices,
      messages: this.messages,
      error: this.failure,
    };
  }

  /**
   * Runs one matching handler block; a handler that builds anything stops with
   * a mistake, since handlers only check and change inputs.
   *
   * @param handler Handler block.
   * @param context Matrix and flatness.
   */
  private handlerRun(handler: SolidScriptBlockNode<Command>, context: SolidScriptContext): void {
    if (handler.children.length > 0) this.linesRun(handler.children, this.root, context);
    this.stopping = false;
    if (this.steps.length > 0 && !this.failure)
      this.failure = solidScriptFailure(
        this.steps[0] ?? handler.line,
        `line ${this.steps[0] ?? handler.line}: ${handler.command.label} blocks only check and change inputs; objects are built by the script from the top`,
      );
  }

  /** Marks the machine used; a machine runs once. */
  private useOnce(): void {
    if (this.used) throw new Error('a script machine runs once; make a new one for every run');
    this.used = true;
    for (const [name, value] of solidScriptPersistentRead(this.inputs, this.persistentStored))
      this.persistent.variableDefine(solidScriptNameKey(name), value);
    this.persistentSnapshot();
  }

  /**
   * Runs lines one after the other in a new scope. Parts defined among them are
   * known to all of them, and each Part is also stored as a variable.
   *
   * @param lines Lines.
   * @param parent Enclosing scope.
   * @param context Matrix and flatness.
   * @param scope Scope to run in; a new child of the parent by default.
   * @param known Kept run views of the lines.
   * @returns Shapes in line order.
   */
  linesRun(
    lines: readonly SolidScriptBlockNode<Command>[],
    parent: SolidScriptScope,
    context: SolidScriptContext,
    scope = new SolidScriptScope(parent),
    known = solidScriptRunsKnown(lines, SolidScriptBlockRunFlow.build),
  ): SolidScriptShape[] {
    const { runs } = known;
    this.definitionsRegister(lines);
    const built: SolidScriptShape[] = [];
    this.builtStack.push(built);
    this.builtFrames.enter(context.matrix);
    try {
      for (let index = 0; index < lines.length; index++) {
        const shapes = this.lineRun(lines[index]!, scope, context, runs[index]!);
        for (const shape of shapes) built.push(shape);
        if (this.systemPending) this.systemPendingCapture();
      }
    } finally {
      this.builtStack.pop();
      this.builtFrames.leave();
    }
    return built;
  }

  /**
   * Keeps the system lists and the lines passed once the last step shown is
   * built, as its line reads the lists as they are now.
   */
  private systemPendingCapture(): void {
    this.systemPending = false;
    this.systemSeen = this.systemCapture();
    this.passedSeen = [...this.profile.keys()];
  }

  /**
   * Runs one line unless the run already stopped.
   *
   * @param node Line.
   * @param scope Scope.
   * @param context Matrix and flatness.
   * @param known Kept run view of the line.
   * @returns Shapes.
   */
  private lineRun(
    node: SolidScriptBlockNode<Command>,
    scope: SolidScriptScope,
    context: SolidScriptContext,
    known = solidScriptRunKnown(node, SolidScriptBlockRunFlow.build),
  ): SolidScriptShape[] {
    if (known.definition) return [];
    if (this.profiling) this.lineSeenNote(node.line, scope);
    if (this.breakReached(node.line, scope)) return [];
    if (this.profiling) return this.lineProfiled(node, scope, context, known);
    return this.lineExecute(node, scope, context, known);
  }

  /**
   * Runs one line that is not a definition and not paused at.
   *
   * @param node Line.
   * @param scope Scope.
   * @param context Matrix and flatness.
   * @param known Kept run view of the line.
   * @returns Shapes.
   */
  private lineExecute(
    node: SolidScriptBlockNode<Command>,
    scope: SolidScriptScope,
    context: SolidScriptContext,
    known: SolidScriptLineRun,
  ): SolidScriptShape[] {
    if (this.lineSkipped()) return [];
    const outer = this.line;
    this.line = node.line;
    const line = this.runOf(node, scope, context, known);
    line.busy = true;
    try {
      this.workTake();
      const shapes = node.command.execute(line.run);
      if (node.command.builds) this.builtNote(node, scope, shapes);
      if (this.lineEmptyOpen(node, shapes)) this.emptyWarn(node);
      return this.intoShapes(node, shapes);
    } catch (error) {
      this.lineFailed(node, scope, error);
      return [];
    } finally {
      line.busy = false;
      this.line = outer;
    }
  }

  /**
   * Tells whether a block that opens built nothing and holds no lines, which
   * deserves a warning.
   *
   * @param node Line.
   * @param shapes Shapes the line built.
   * @returns True for an empty open block.
   */
  private lineEmptyOpen(node: SolidScriptBlockNode<Command>, shapes: readonly SolidScriptShape[]): boolean {
    return (
      shapes.length === 0 && node.command.nesting === 'open' && node.children.length === 0 && !node.otherwise?.length
    );
  }

  /**
   * Keeps the first mistake of the run, with a hint about the name it likely
   * means, and watches the scope where it happened.
   *
   * @param node Line that failed.
   * @param scope Scope.
   * @param error What it threw.
   */
  private lineFailed(node: SolidScriptBlockNode<Command>, scope: SolidScriptScope, error: unknown): void {
    if (!this.failure && !this.paused) this.watch(scope);
    this.failure = solidScriptFailureKeep(
      this.failure,
      this.paused !== null,
      solidScriptMistakeHinted(
        error,
        node,
        (name) => scope.variableHas(solidScriptNameKey(name)),
        (name) => this.nameWritten(name),
      ),
      node.line,
    );
  }

  /**
   * Tells whether the run stopped, by a mistake, a pause, Stop Script or
   * Return, so no more lines and loop rounds run.
   *
   * @returns True when it stopped.
   */
  halted(): boolean {
    return this.failure !== null || this.paused !== null || this.leaving || this.stopping;
  }

  /**
   * Tells whether lines are skipped now: the run stopped, or a Stop Loop or
   * Next Round is leaving its loops.
   *
   * @returns True when they are.
   */
  private lineSkipped(): boolean {
    return this.halted() || this.loops.jumping;
  }

  /**
   * Runs one line and adds its count and time to the profile; a line that calls
   * itself is timed once, by its outermost run.
   *
   * @param node Line.
   * @param scope Scope.
   * @param context Matrix and flatness.
   * @param known Kept run view of the line.
   * @returns Shapes.
   */
  private lineProfiled(
    node: SolidScriptBlockNode<Command>,
    scope: SolidScriptScope,
    context: SolidScriptContext,
    known: SolidScriptLineRun,
  ): SolidScriptShape[] {
    if (this.lineSkipped()) return [];
    let entry = this.profile.get(node.line);
    if (!entry) this.profile.set(node.line, (entry = { count: 0, ms: 0 }));
    entry.count += 1;
    if (this.profiled.has(node.line)) return this.lineExecute(node, scope, context, known);
    this.profiled.add(node.line);
    const started = performance.now();
    try {
      return this.lineExecute(node, scope, context, known);
    } finally {
      this.profiled.delete(node.line);
      entry.ms += performance.now() - started;
    }
  }

  /**
   * Records a breakpoint line about to run, and pauses the run when it is the
   * hit to pause at: nothing after it runs, and the variables are the ones the
   * line would see.
   *
   * @param line Line about to run.
   * @param scope Scope it runs in.
   * @returns True when the run paused here.
   */
  private breakReached(line: number, scope: SolidScriptScope): boolean {
    if (!this.breakpoints?.lines.has(line) || this.failure || this.paused || this.stopping) return false;
    const reached = { line, steps: this.steps.length };
    this.breaks.push(reached);
    if (this.breaks.length !== this.breakpoints.pauseAt) return false;
    this.paused = reached;
    this.watch(scope);
    this.systemSeen = this.systemCapture();
    return true;
  }

  /**
   * Runs one step at a line unless the run already stopped; a mistake stops the
   * run there, keeping everything built before it.
   *
   * @param line Line number.
   * @param step Step to run.
   * @returns Its result, or undefined when the run stopped.
   */
  protected guarded<T>(line: number, step: () => T): T | undefined {
    if (this.lineSkipped()) return undefined;
    const outer = this.line;
    this.line = line;
    try {
      this.workTake();
      return step();
    } catch (error) {
      this.failure = solidScriptFailureKeep(this.failure, this.paused !== null, error, line);
      return undefined;
    } finally {
      this.line = outer;
    }
  }

  /**
   * Ties the kept run view of a line to this run, or a new one while the kept
   * one is running, such as in a Function that calls itself.
   *
   * @param node Line.
   * @param scope Scope.
   * @param context Matrix and flatness.
   * @param known Kept run view of the line.
   * @returns Run view of the line.
   */
  private runOf(
    node: SolidScriptBlockNode<Command>,
    scope: SolidScriptScope,
    context: SolidScriptContext,
    known: SolidScriptLineRun,
  ): SolidScriptLineRun {
    const line = known.busy ? solidScriptRunMake(node, SolidScriptBlockRunFlow.build) : known;
    line.state.machine = this;
    line.state.scope = scope;
    line.state.context = context;
    return line;
  }

  /**
   * Evaluates one field of a line.
   *
   * @param fields Fields of the line read so far, by key.
   * @param node Line.
   * @param key Field key.
   * @param scope Scope.
   * @returns Value.
   */
  fieldValue(
    fields: Map<string, SolidScriptLineField>,
    node: SolidScriptBlockNode<Command>,
    key: string,
    scope: SolidScriptScope,
  ): SolidScriptValue {
    return this.fieldRead(solidScriptLineFieldOf(fields, node, key), scope);
  }

  /**
   * Reads a field of a line in a scope, the one way every field is read; a
   * mistake names the field unless the message already starts with it.
   *
   * @param field Field, from solidScriptLineFieldMake.
   * @param scope Scope.
   * @returns Value.
   */
  fieldRead(field: SolidScriptLineField, scope: SolidScriptScope): SolidScriptValue {
    try {
      return field.compiled(this.fieldContext(scope));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(message.startsWith(`${field.label} `) ? message : `${field.label}: ${message}`);
    }
  }

  /**
   * Fails when a shape is built among the Point lines of a Polyhedron or
   * Polygon.
   *
   * @param node Line.
   */
  gatherCheck(node: SolidScriptBlockNode<Command>): void {
    solidScriptMachineGatherCheck(this.gathering, node.command.label);
  }

  /**
   * Fails when a shape is drawn where it cannot be: flat shapes only inside
   * Linear Extrude, solids only outside it.
   *
   * @param node Line.
   * @param context Matrix and flatness.
   * @param flat True for a flat shape.
   */
  flatCheck(node: SolidScriptBlockNode<Command>, context: SolidScriptContext, flat: boolean): void {
    solidScriptMachineFlatCheck(node.command.label, context.planar, flat);
  }

  /**
   * Records one shape step at the current line.
   *
   * @param scope Scope of the shape, watched while the step gets built.
   * @returns True while the step is within the step limit and gets built.
   */
  stepTake(scope: SolidScriptScope): boolean {
    this.steps.push(this.line);
    if (this.steps.length > this.stepLimit) return false;
    this.watch(scope);
    if (this.steps.length === this.stepLimit) this.systemPending = true;
    this.solids += 1;
    if (this.solids > SOLID_SCRIPT_LIMITS.brushes)
      throw new Error(
        `this line made more than ${solidScriptLimitCount(SOLID_SCRIPT_LIMITS.brushes)} solids. Change the Count, or split this into smaller generators.`,
      );
    return true;
  }

  /**
   * Remembers the scope and the call stack of a step, for the debugger.
   *
   * @param scope Scope of the running line.
   */
  private watch(scope: SolidScriptScope): void {
    this.watched = scope;
    this.watchedValues = this.steps.length === this.stepLimit ? scope.variablesVisible() : null;
    this.stackSeen = this.stack.map((frame) => this.frameView(frame, frame.locals?.variablesVisible() ?? new Map()));
  }

  /**
   * Shows one running Function or part as the debugger lists it.
   *
   * @param frame Frame.
   * @param locals Its own variables.
   * @returns Frame with its variables as text.
   */
  private frameView(frame: SolidScriptFrame, locals: ReadonlyMap<string, SolidScriptValue>): SolidScriptFrameView {
    const name = this.nameShown(solidScriptNameKey(frame.name));
    return {
      name: frame.kind === 'function' ? `${name}()` : `part ${name}`,
      line: frame.line,
      locals: [...locals].map(([key, value]) =>
        solidScriptVariableView(this.nameShown(`${SOLID_SCRIPT_LOCAL_PREFIX}${key}`), value),
      ),
    };
  }

  /**
   * Keeps the variables a line sees just before it runs, replacing those of its
   * earlier runs, while the run is still before where its values get shown: not
   * after a stop, nor past the last step within the step limit. Once too many
   * values were kept, the line keeps nothing instead of older values.
   *
   * @param line 1-based line about to run.
   * @param scope Scope it runs in.
   */
  private lineSeenNote(line: number, scope: SolidScriptScope): void {
    if (this.lineSkipped() || this.passedSeen !== null) return;
    if (this.lineSeenValues >= SOLID_SCRIPT_SEEN_LIMIT) {
      this.lineSeen.set(line, null);
      return;
    }
    // Values never change in place, so the bindings alone keep them as they are now.
    const variables = scope.variablesVisible();
    const stack = this.stack.map((frame) => ({ frame, locals: frame.locals?.variablesVisible() ?? new Map() }));
    this.lineSeenValues += 1 + variables.size;
    for (const frame of stack) this.lineSeenValues += frame.locals.size;
    this.lineSeen.set(line, { variables, stack });
  }

  /**
   * Turns the kept variables of every line into text.
   *
   * @returns Variables and stack just before each line last ran, by line; null
   *   for a line that ran too often to keep them.
   */
  private lineSeenViews(): Map<number, SolidScriptLineSeen | null> {
    const views = new Map<number, SolidScriptLineSeen | null>();
    for (const [line, seen] of this.lineSeen)
      views.set(
        line,
        seen && {
          variables: [...seen.variables].map(([name, value]) =>
            solidScriptVariableView(this.spellings.get(name) ?? name, value),
          ),
          stack: seen.stack.map(({ frame, locals }) => this.frameView(frame, locals)),
        },
      );
    return views;
  }

  /**
   * Reads every system list of the catalog, such as [$Selected.Faces], as the
   * run holds them now.
   *
   * @returns The lists with their values as text.
   */
  private systemCapture(): SolidScriptVariable[] {
    this.capturingSystem = true;
    try {
      const seen: SolidScriptVariable[] = [];
      for (const entry of SOLID_SCRIPT_SYSTEM_CATALOG) {
        const list = this.systemList(solidScriptNameKey(entry.name.slice(1)));
        if (list !== undefined) seen.push(solidScriptVariableView(entry.name, list));
      }
      return seen;
    } finally {
      this.capturingSystem = false;
    }
  }

  /** Counts one step of work and stops a run that never ends. */
  workTake(): void {
    this.work += 1;
    if (this.work > SOLID_SCRIPT_WORK_LIMIT)
      throw new Error(
        `the script stopped after ${solidScriptLimitCount(SOLID_SCRIPT_WORK_LIMIT)} steps of work. Check Repeat ranges, or split this into smaller generators.`,
      );
  }
}
