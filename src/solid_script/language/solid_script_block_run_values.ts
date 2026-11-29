import { solidScriptValueReadOnlyMark } from './solid_script_value_share.js';
import { solidScriptEachUsed } from './solid_script_each_uses.js';
import { SOLID_SCRIPT_USE_GENERATOR } from './solid_script_system.js';
import { SolidScriptBlockArguments } from './solid_script_block_arguments.js';
import {
  solidScriptFieldArguments,
  solidScriptFieldList,
  solidScriptFieldResolve,
  solidScriptFieldSplit,
} from './solid_script_field.js';
import { solidScriptNameKey } from './solid_script_name_key.js';
import { solidScriptLineFieldOf } from './solid_script_machine_runs.js';
import { solidScriptGeometryLeaves } from './solid_script_geometry.js';
import { solidScriptValueText, type SolidScriptValue } from './solid_script_value.js';
import { type SolidScriptBlockRun, type SolidScriptMachineCommand } from './solid_script_machine_types.js';
import { SolidScriptBlockRunBase } from './solid_script_block_run_base.js';

/**
 * Run view members that read fields, variables, inputs and selections of a
 * running line.
 */
export abstract class SolidScriptBlockRunValues<
  Command extends SolidScriptMachineCommand,
> extends SolidScriptBlockRunBase<Command> {
  /** The values member of the run view; see SolidScriptBlockRun. */
  readonly values: SolidScriptBlockRun['values'] = (key) =>
    solidScriptFieldArguments(this.node.command.valueText(this.node.values, key)).map((piece, index) => {
      try {
        return solidScriptFieldResolve('value', piece, this.state.machine.fieldContext(this.state.scope));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`value ${index + 1}: ${message}`);
      }
    });

  /** The planar member of the run view; see SolidScriptBlockRun. */
  get planar(): boolean {
    return this.state.context.planar;
  }

  /** The fields member of the run view; see SolidScriptBlockRun. */
  readonly fields: SolidScriptBlockRun['fields'] = () => {
    const values = new Map<string, SolidScriptValue>();
    for (const key of this.evaluated)
      if (!solidScriptEachUsed(solidScriptLineFieldOf(this.lineFields, this.node, key).text))
        values.set(key, this.value(key));
    return new SolidScriptBlockArguments(values, this.labels);
  };

  /** The text member of the run view; see SolidScriptBlockRun. */
  readonly text: SolidScriptBlockRun['text'] = (key) => {
    const field = solidScriptLineFieldOf(this.lineFields, this.node, key);
    return field.text.includes('[') ? solidScriptValueText(this.value(key)) : field.text;
  };

  /** The source member of the run view; see SolidScriptBlockRun. */
  readonly source: SolidScriptBlockRun['source'] = (key) =>
    solidScriptLineFieldOf(this.lineFields, this.node, key).text;

  /** The list member of the run view; see SolidScriptBlockRun. */
  readonly list: SolidScriptBlockRun['list'] = (key) =>
    solidScriptFieldList(solidScriptLineFieldOf(this.lineFields, this.node, key).text, (item) =>
      solidScriptFieldResolve('value', item, this.state.machine.fieldContext(this.state.scope)),
    );

  /** The value items member of the run view; see SolidScriptBlockRun. */
  readonly valueItems: SolidScriptBlockRun['valueItems'] = (key) => {
    const field = solidScriptLineFieldOf(this.lineFields, this.node, key);
    field.listed ??= solidScriptFieldSplit(field.text, ',').length > 1;
    return field.listed ? this.list(key) : this.value(key);
  };

  /** The variable set member of the run view; see SolidScriptBlockRun. */
  readonly variableSet: SolidScriptBlockRun['variableSet'] = (name, assigned) =>
    this.state.machine.variableSet(this.state.scope, name, assigned);

  /** The variable write member of the run view; see SolidScriptBlockRun. */
  readonly variableWrite: SolidScriptBlockRun['variableWrite'] = (name, key, copied = false) => {
    this.state.machine.variableWrite(this.state.scope, name, key, this.runView, copied);
  };

  /** The value copy member of the run view; see SolidScriptBlockRun. */
  readonly valueCopy: SolidScriptBlockRun['valueCopy'] = (value, shown) => this.state.machine.valueCopied(value, shown);

  /** The positions move member of the run view; see SolidScriptBlockRun. */
  readonly positionsMove: SolidScriptBlockRun['positionsMove'] = (items, to) =>
    this.state.machine.positionsMove(items, this.node.command.label, to);

  /** The built member of the run view; see SolidScriptBlockRun. */
  readonly built: SolidScriptBlockRun['built'] = () =>
    this.state.machine.shapesLatest(this.state.machine.builtStack.flat());

  /** The elements member of the run view; see SolidScriptBlockRun. */
  get elements(): SolidScriptBlockRun['elements'] {
    return this.state.machine.elements;
  }

  /** The selected get member of the run view; see SolidScriptBlockRun. */
  readonly selectedGet: SolidScriptBlockRun['selectedGet'] = (kind) => {
    const list = this.state.machine.systemList(`selected.${kind}`);
    return Array.isArray(list) ? [...list] : [];
  };

  /** The selected set member of the run view; see SolidScriptBlockRun. */
  readonly selectedSet: SolidScriptBlockRun['selectedSet'] = (kind, values) => {
    this.state.machine.selected[kind] = [...values];
  };

  /** The select fresh member of the run view; see SolidScriptBlockRun. */
  readonly selectFresh: SolidScriptBlockRun['selectFresh'] = (kind, items) =>
    this.state.machine.selectFresh(kind, items);

  /** The select note member of the run view; see SolidScriptBlockRun. */
  readonly selectNote: SolidScriptBlockRun['selectNote'] = (kind, items) => this.state.machine.selectNote(kind, items);

  /** The of values member of the run view; see SolidScriptBlockRun. */
  readonly ofValues: SolidScriptBlockRun['ofValues'] = () =>
    this.state.machine.ofRead(this.node, this.value, (item) =>
      solidScriptFieldResolve('value', item, this.state.machine.fieldContext(this.state.scope)),
    );

  /** The inputs built member of the run view; see SolidScriptBlockRun. */
  readonly inputsBuilt: SolidScriptBlockRun['inputsBuilt'] = (shapes) => {
    this.state.machine.received = solidScriptGeometryLeaves([...shapes]);
  };

  /** The received latest member of the run view; see SolidScriptBlockRun. */
  readonly receivedLatest: SolidScriptBlockRun['receivedLatest'] = () => this.state.machine.receivedLatest();

  /** The received modes member of the run view; see SolidScriptBlockRun. */
  readonly receivedModes: SolidScriptBlockRun['receivedModes'] = () => this.state.machine.receivedModes();

  /** The leaf latest member of the run view; see SolidScriptBlockRun. */
  readonly leafLatest: SolidScriptBlockRun['leafLatest'] = (leaf) => this.state.machine.leafLatestOf(leaf);

  /** The leaf replace member of the run view; see SolidScriptBlockRun. */
  readonly leafReplace: SolidScriptBlockRun['leafReplace'] = (leaf, found) => {
    this.state.machine.leafRewrite(leaf, found);
  };

  /** The path drawn member of the run view; see SolidScriptBlockRun. */
  readonly pathDrawn: SolidScriptBlockRun['pathDrawn'] = (element) => this.state.machine.paths.drawn(element);

  /** The path replace member of the run view; see SolidScriptBlockRun. */
  readonly pathReplace: SolidScriptBlockRun['pathReplace'] = (element, by) =>
    this.state.machine.paths.replace(element, by, this.state.machine.builtStack);

  /** The tool copy start member of the run view; see SolidScriptBlockRun. */
  readonly toolCopyStart: SolidScriptBlockRun['toolCopyStart'] = () => this.state.machine.toolCopyStart();

  /** The tool copy end member of the run view; see SolidScriptBlockRun. */
  readonly toolCopyEnd: SolidScriptBlockRun['toolCopyEnd'] = () => this.state.machine.toolCopyEnd();

  /** The tool copy results member of the run view; see SolidScriptBlockRun. */
  readonly toolCopyResults: SolidScriptBlockRun['toolCopyResults'] = () => this.state.machine.toolCopyResults();

  /** The part adopt member of the run view; see SolidScriptBlockRun. */
  readonly partAdopt: SolidScriptBlockRun['partAdopt'] = (leaves, shapes) =>
    this.state.machine.partAdopt(leaves, shapes);

  /** The fields with member of the run view; see SolidScriptBlockRun. */
  readonly fieldsWith: SolidScriptBlockRun['fieldsWith'] = (variables) => {
    const values = new Map<string, SolidScriptValue>();
    for (const key of this.evaluated) values.set(key, this.valueWith(key, variables));
    return new SolidScriptBlockArguments(values, this.labels);
  };

  /** The print member of the run view; see SolidScriptBlockRun. */
  readonly print: SolidScriptBlockRun['print'] = (text) => {
    this.state.machine.messages.push(text);
    return [];
  };

  /** The warn member of the run view; see SolidScriptBlockRun. */
  readonly warn: SolidScriptBlockRun['warn'] = (text) => {
    this.state.machine.warnings.set(this.state.machine.line, text);
  };

  /** The input value member of the run view; see SolidScriptBlockRun. */
  readonly inputValue: SolidScriptBlockRun['inputValue'] = (name) =>
    this.state.machine.inputs[name] ?? this.state.machine.inputKeyed().get(solidScriptNameKey(name));

  /** The resource member of the run view; see SolidScriptBlockRun. */
  readonly resource: SolidScriptBlockRun['resource'] = (name) => this.state.machine.resourceValue(name);

  /** The use member of the run view; see SolidScriptBlockRun. */
  readonly use: SolidScriptBlockRun['use'] = () => this.state.machine.system.use ?? SOLID_SCRIPT_USE_GENERATOR;

  /** The matrix member of the run view; see SolidScriptBlockRun. */
  readonly matrix: SolidScriptBlockRun['matrix'] = () => this.state.context.matrix.clone();

  /** The input define member of the run view; see SolidScriptBlockRun. */
  readonly inputDefine: SolidScriptBlockRun['inputDefine'] = (name, value) => {
    this.state.machine.nameCheck(name, 'an input');
    const key = this.state.machine.nameKey(name);
    if (this.state.machine.readOnly.has(key)) throw new Error(`an input named "${name}" is already defined`);
    if (this.state.scope.variableHas(key))
      throw new Error(`"${name}" is already a variable; inputs come before the lines that use them`);
    this.state.scope.variableDefine(key, solidScriptValueReadOnlyMark(value, 'script input', name.trim()));
    this.state.machine.readOnly.set(key, 'input');
  };

  /** The list read member of the run view; see SolidScriptBlockRun. */
  readonly listRead: SolidScriptBlockRun['listRead'] = (name) => this.state.machine.listRead(this.state.scope, name);

  /** The list update member of the run view; see SolidScriptBlockRun. */
  readonly listUpdate: SolidScriptBlockRun['listUpdate'] = (name, change, create) =>
    this.state.machine.listChange(this.state.scope, name, change, create);

  /** The dictionary change member of the run view; see SolidScriptBlockRun. */
  readonly dictionaryChange: SolidScriptBlockRun['dictionaryChange'] = (name, create, change) =>
    this.state.machine.dictionaryChange(this.state.scope, name, create, change);

  /** The variable delete member of the run view; see SolidScriptBlockRun. */
  readonly variableDelete: SolidScriptBlockRun['variableDelete'] = (name) =>
    this.state.machine.variableDeleteLine(this.state.scope, name);

  /** The variable clear member of the run view; see SolidScriptBlockRun. */
  readonly variableClear: SolidScriptBlockRun['variableClear'] = (name) =>
    this.state.machine.variableClearLine(this.state.scope, name);

  /** The item remove member of the run view; see SolidScriptBlockRun. */
  readonly itemRemove: SolidScriptBlockRun['itemRemove'] = (target) =>
    this.state.machine.variableItemRemove(this.state.scope, target);
}
