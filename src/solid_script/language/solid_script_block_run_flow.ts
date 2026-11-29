import { solidScriptNameKey } from './solid_script_name_key.js';
import { SolidScriptScope } from './solid_script_scope.js';
import { solidScriptScopeElementBind } from './solid_script_scope_element.js';
import { SOLID_SCRIPT_GROUP_MODE_DEFAULT, solidScriptGroupModeOf } from './solid_script_mode.js';
import { solidScriptRunsKnown, type SolidScriptRunBuild } from './solid_script_machine_runs.js';
import { solidScriptValueText, solidScriptValueTruthy } from './solid_script_value.js';
import { type SolidScriptBlockRun, type SolidScriptMachineCommand } from './solid_script_machine_types.js';
import { solidScriptWhileHolds } from './solid_script_loop_control.js';
import { SolidScriptBlockRunShapes } from './solid_script_block_run_shapes.js';

/**
 * Run view of a line: what a running line can read and do, built once per line.
 * Adds loops, branches, groups, parts, returns and handler members.
 */
export class SolidScriptBlockRunFlow<Command extends SolidScriptMachineCommand>
  extends SolidScriptBlockRunShapes<Command>
  implements SolidScriptBlockRun
{
  /** Builds the run view of a line, for the kept run views. */
  static readonly build: SolidScriptRunBuild = (node, state) => new SolidScriptBlockRunFlow(node, state);

  protected readonly lineBuild: SolidScriptRunBuild = SolidScriptBlockRunFlow.build;

  /**
   * The whole run view of the line.
   *
   * @returns This run view.
   */
  protected get runView(): SolidScriptBlockRun {
    return this;
  }

  /** The repeated member of the run view; see SolidScriptBlockRun. */
  readonly repeated: SolidScriptBlockRun['repeated'] = (counter, values, keyed) => {
    this.state.machine.nameCheck(counter, 'a counter');
    this.state.machine.writableCheck(counter);
    const key = this.state.machine.nameKey(counter);
    if (keyed) {
      this.state.machine.nameCheck(keyed.name, 'a key');
      this.state.machine.writableCheck(keyed.name);
    }
    const keyName = keyed ? this.state.machine.nameKey(keyed.name) : '';
    return this.looped((index, inner) => {
      if (index >= values.length) return false;
      const round = values[index];
      inner.variableDefine(key, round);
      if (keyed) inner.variableDefine(keyName, keyed.keys[index]);
      solidScriptScopeElementBind(inner, round, index, this.state.machine.elements);
      return true;
    });
  };

  /** The while repeated member of the run view; see SolidScriptBlockRun. */
  readonly whileRepeated: SolidScriptBlockRun['whileRepeated'] = (counter, condition) => {
    this.state.machine.nameCheck(counter, 'a counter');
    this.state.machine.writableCheck(counter);
    const key = this.state.machine.nameKey(counter);
    return this.looped((index, inner) => {
      inner.variableDefine(key, index);
      return solidScriptWhileHolds(index, () =>
        solidScriptValueTruthy(this.state.machine.fieldValue(this.lineFields, this.node, condition, inner)),
      );
    });
  };

  /** The loop jump member of the run view; see SolidScriptBlockRun. */
  readonly loopJump: SolidScriptBlockRun['loopJump'] = (levels, next) => {
    this.state.machine.loops.jumpStart(this.node.command.label, levels, next);
    return [];
  };

  /** The branched member of the run view; see SolidScriptBlockRun. */
  readonly branched: SolidScriptBlockRun['branched'] = (holds) => {
    const lines = holds ? this.node.children : (this.node.otherwise ?? []);
    if (lines.length === 0) return [];
    const known = holds ? this.children() : solidScriptRunsKnown(lines, this.lineBuild);
    return this.state.machine.linesRun(
      lines,
      this.state.scope,
      this.state.context,
      new SolidScriptScope(this.state.scope),
      known,
    );
  };

  /** The in place member of the run view; see SolidScriptBlockRun. */
  readonly inPlace: SolidScriptBlockRun['inPlace'] = () =>
    this.state.machine.linesRun(
      this.node.children,
      this.state.scope,
      this.state.context,
      this.state.scope,
      this.children(),
    );

  /** The output stamp member of the run view; see SolidScriptBlockRun. */
  readonly outputStamp: SolidScriptBlockRun['outputStamp'] = (value) =>
    this.state.machine.modeRolePlaced(this.state.machine.outputStamp(value, this.state.scope, this.state.context));

  /** The grouped member of the run view; see SolidScriptBlockRun. */
  readonly grouped: SolidScriptBlockRun['grouped'] = () => {
    this.state.machine.groupEnter();
    try {
      return this.state.machine.modeRolePlaced(
        this.state.machine.grouped(
          this.inside(this.state.context),
          this.labelOf(),
          solidScriptGroupModeOf(this.modeOf()['mode']) ?? SOLID_SCRIPT_GROUP_MODE_DEFAULT,
          this.node,
        ),
      );
    } finally {
      this.state.machine.groupLeave();
    }
  };

  /** The part keep member of the run view; see SolidScriptBlockRun. */
  readonly partKeep: SolidScriptBlockRun['partKeep'] = () =>
    this.state.machine.partKeep(
      this.node,
      solidScriptValueText(this.value('name')).trim(),
      solidScriptGroupModeOf(this.modeOf()['mode']) ?? SOLID_SCRIPT_GROUP_MODE_DEFAULT,
      this.state.scope,
      (inner) => {
        this.state.machine.groupEnter();
        try {
          return this.state.machine.linesRun(this.node.children, inner, this.state.context, inner, this.children());
        } finally {
          this.state.machine.groupLeave();
        }
      },
    );

  /** The leave member of the run view; see SolidScriptBlockRun. */
  readonly leave: SolidScriptBlockRun['leave'] = (returned) => {
    const frame = this.state.machine.stack[this.state.machine.stack.length - 1];
    if (!frame) throw new Error('Return leaves a Function or a part, so it only works inside one of them');
    if (returned !== undefined) {
      if (frame.kind !== 'function')
        throw new Error('a Return with a Value only works in a Function; a part hands back results in variables');
      frame.returned = { value: returned };
    }
    this.state.machine.leaving = true;
    return [];
  };

  /** The stop member of the run view; see SolidScriptBlockRun. */
  readonly stop: SolidScriptBlockRun['stop'] = () => {
    this.state.machine.stopping = true;
    return [];
  };

  /** The call member of the run view; see SolidScriptBlockRun. */
  readonly call: SolidScriptBlockRun['call'] = (name, values, result) =>
    this.state.machine.functionCallLine(name, values, result, this.state.scope, this.state.context);

  /** The handling member of the run view; see SolidScriptBlockRun. */
  get handling(): boolean {
    return this.state.machine.handling;
  }

  /** The input set member of the run view; see SolidScriptBlockRun. */
  readonly inputSet: SolidScriptBlockRun['inputSet'] = (name, assigned) => {
    if (!this.state.machine.handling)
      throw new Error('Set Input only works in When Input Changes or When Button Pressed; the inspector sets inputs');
    const key = solidScriptNameKey(name);
    if (this.state.machine.readOnly.get(key) !== 'input')
      throw new Error(`there is no input "${name}"; add an Input line for it`);
    this.state.machine.root.variableSet(key, assigned);
    this.state.machine.inputsChanged[this.state.machine.spellings.get(key) ?? name] = solidScriptValueText(assigned);
  };

  /** The notice member of the run view; see SolidScriptBlockRun. */
  readonly notice: SolidScriptBlockRun['notice'] = (text) => {
    if (!this.state.machine.handling)
      throw new Error('Show Message only works in When Input Changes or When Button Pressed; use Echo here');
    this.state.machine.notices.push(text);
  };

  /** The widget add member of the run view; see SolidScriptBlockRun. */
  readonly widgetAdd: SolidScriptBlockRun['widgetAdd'] = (widget) => {
    if (
      'writes' in widget &&
      widget.writes !== '' &&
      this.state.machine.readOnly.get(solidScriptNameKey(widget.writes)) !== 'input'
    )
      throw new Error(`there is no input "${widget.writes}" to write; add an Input line for it above`);
    this.state.machine.widgets.push({ ...widget, line: this.state.machine.line });
  };
}
