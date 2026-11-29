import { solidScriptInputValue } from '@/solid_script/language/solid_script_input.js';
import type * as THREE from 'three';
import type { McpToolResult } from '@/ai/shared/mcp_protocol_types.js';
import { CommandModifierStackSet } from '@/modifier/stack/command_modifier_stack_set.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierStackPatch } from '@/modifier/stack/modifier_stack_operations.js';
import {
  MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY,
  MODIFIER_STACK_SOLID_SCRIPT_KEY,
  MODIFIER_STACK_SOLID_SCRIPT_KIND,
  MODIFIER_STACK_SOLID_SCRIPT_PERSISTENT_KEY,
} from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';
import {
  solidScriptDocumentEditModeAfter,
  solidScriptDocumentNormalize,
  type SolidScriptDocument,
} from '@/solid_script/document/solid_script_document.js';
import { solidScriptEditorCurrentGet } from '@/solid_script/ui/solid_script_editor_open.js';
import {
  geometryScriptCommandGet,
  geometryScriptCommandList,
  geometryScriptCommandSearch,
} from './editor_api_geometry_script_command.js';
import { geometryScriptExampleGet, geometryScriptExampleList } from './editor_api_geometry_script_examples.js';
import { geometryScriptLinesRead, type GeometryScriptLineArgs } from './editor_api_geometry_script_lines.js';
import { solidScriptDocumentListing } from '@/solid_script/document/solid_script_document_listing.js';
import { solidScriptErrorText } from '@/solid_script/language/solid_script_error.js';
import { solidScriptProgramEvaluate, solidScriptProgramHandle } from '@/solid_script/language/solid_script_program.js';
import { solidScriptPersistentRecordApply } from '@/solid_script/language/persistent/solid_script_persistent_record.js';
import type { SolidScriptEvent } from '@/solid_script/language/solid_script_machine_types.js';
import { solidScriptInputsList } from '@/solid_script/language/solid_script_input.js';
import {
  solidScriptDocumentInputLayout,
  solidScriptInputRulesHold,
} from '@/solid_script/document/solid_script_document_inputs.js';
import { solidScriptReference } from '@/solid_script/reference/solid_script_reference.js';
import { solidScriptInspectorInputValues } from '@/solid_script/ui/solid_script_inspector_inputs.js';
import type { EditorApiHost } from './editor_api_host.js';
import { modifierObjectFind } from './modifier/editor_api_modifier_lookup.js';
import { failResult, okResult } from './editor_api_result.js';

export type { GeometryScriptLineArgs };
export { geometryScriptLinesRead };

/** Arguments of geometry_script_generator_set. */
export interface GeometryScriptGeneratorSetArgs {
  objectId: string;
  name?: string;
  lines?: unknown;
  placement?: string;
  inputs?: Record<string, unknown>;
  press?: string;
}

/** What the inspector event handlers of one set answered. */
interface GeometryScriptHandled {
  inputs: Record<string, string>;
  persistent: Record<string, unknown>;
  notices: string[];
  errors: string[];
}

/** Box mappings a SolidScript generator offers. */
const GEOMETRY_SCRIPT_PLACEMENTS = ['origin', 'fit', 'stretch'];

/** A SolidScript generator found by id. */
interface GeometryScriptGenerator {
  node: THREE.Object3D;
  stepId: string;
  parameters: Record<string, unknown>;
}

/**
 * Reads and writes the script of SolidScript generators, with the same command
 * lines the script editor offers.
 */
export class EditorApiGeometryScript {
  /**
   * Creates the part.
   *
   * @param host Injected editor systems.
   */
  constructor(private readonly host: EditorApiHost) {}

  /**
   * Returns the full SolidScript reference.
   *
   * @returns The reference as Markdown text.
   */
  reference(): McpToolResult {
    return okResult('SolidScript reference', { reference: solidScriptReference() });
  }

  /**
   * Lists the commands of the script editor.
   *
   * @returns Commands with their values, help and an example line.
   */
  commandList(): McpToolResult {
    return geometryScriptCommandList();
  }

  /**
   * Returns one or more commands by id or label.
   *
   * @param names A command id or label, or a list of them.
   * @returns The matching commands.
   */
  commandGet(names: unknown): McpToolResult {
    return geometryScriptCommandGet(names);
  }

  /**
   * Finds commands whose names or help match a search.
   *
   * @param query Words to search for.
   * @returns Matching commands, best first.
   */
  commandSearch(query: unknown): McpToolResult {
    return geometryScriptCommandSearch(query);
  }

  /**
   * Lists the built-in examples the Examples window shows.
   *
   * @returns Examples with their names, groups and summaries.
   */
  exampleList(): McpToolResult {
    return geometryScriptExampleList();
  }

  /**
   * Returns one built-in example, including its command lines.
   *
   * @param name Example id or name.
   * @returns The example.
   */
  exampleGet(name: unknown): McpToolResult {
    return geometryScriptExampleGet(name);
  }

  /**
   * Reads the script open in the script editor.
   *
   * @returns The open script, or an error when none is open.
   */
  editorGet(): McpToolResult {
    const editor = solidScriptEditorCurrentGet();
    if (!editor) return failResult(geometryScriptEditorClosed());
    return this.editorResult(editor);
  }

  /**
   * Replaces the script open in the script editor, as one step of that editor's
   * history.
   *
   * @param args New name and lines; omitted fields stay as they are.
   * @returns The open script, or an error when none is open.
   */
  editorSet(args: { name?: string; lines?: unknown }): McpToolResult {
    const editor = solidScriptEditorCurrentGet();
    if (!editor) return failResult(geometryScriptEditorClosed());
    const document = this.editorDocument(args, editor.script());
    if (typeof document === 'string') return failResult(document);
    editor.scriptSet(document);
    return this.editorResult(editor);
  }

  /**
   * Describes the script currently open in the editor.
   *
   * @param editor Open script editor.
   * @returns The open script.
   */
  private editorResult(editor: NonNullable<ReturnType<typeof solidScriptEditorCurrentGet>>): McpToolResult {
    const { node, stepId } = editor.generator();
    const entry = ModifierVolume.read(node).modifiers.find((modifier) => modifier.id === stepId);
    if (!entry) return failResult(geometryScriptEditorClosed());
    const document = solidScriptDocumentNormalize(editor.script());
    return okResult(
      `${document.blocks.length} lines`,
      this.describe({ node, stepId, parameters: entry.parameters }, document),
    );
  }

  /**
   * Builds the script the open editor should store.
   *
   * @param args New name and lines.
   * @param current The script already open.
   * @returns The new script, or an error.
   */
  private editorDocument(
    args: { name?: string; lines?: unknown },
    current: SolidScriptDocument,
  ): SolidScriptDocument | string {
    const name = args.name ?? current.name;
    if (args.lines === undefined) return { ...current, name };
    const blocks = geometryScriptLinesRead(args.lines);
    if (typeof blocks === 'string') return blocks;
    return { ...current, name, blocks };
  }

  /**
   * Reads a generator's script.
   *
   * @param objectId Generator node id.
   * @returns Name, lines, placement, solid count and the first error.
   */
  generatorGet(objectId: string): McpToolResult {
    const generator = this.generatorFind(objectId);
    if (typeof generator === 'string') return failResult(generator);
    const document = solidScriptDocumentNormalize(generator.parameters[MODIFIER_STACK_SOLID_SCRIPT_KEY]);
    return okResult(`${document.blocks.length} lines`, this.describe(generator, document));
  }

  /**
   * Replaces a generator's script name, lines, placement and input values as
   * one undo step.
   *
   * @param args Generator, new name, new command lines, placement and input
   *   values.
   * @returns The stored script.
   */
  generatorSet(args: GeometryScriptGeneratorSetArgs): McpToolResult {
    const generator = this.generatorFind(args.objectId);
    if (typeof generator === 'string') return failResult(generator);
    const read = this.generatorSetRead(args, generator);
    if (typeof read === 'string') return failResult(read);
    const { document, typed, events } = read;
    const storedPersistent =
      (generator.parameters[MODIFIER_STACK_SOLID_SCRIPT_PERSISTENT_KEY] as Record<string, unknown> | undefined) ?? {};
    const handled = geometryScriptHandle(document, events, typed, storedPersistent);
    this.generatorStore(generator, document, handled, args.placement);
    const result = this.generatorGet(args.objectId);
    if (events.length === 0) return result;
    return { ...result, data: { ...(result.data as object), notices: handled.notices, handlerErrors: handled.errors } };
  }

  /**
   * Reads what a set asks for: a known placement, the new script, its input
   * values and the inspector events they cause.
   *
   * @param args Set arguments.
   * @param generator Generator, for the current script and values.
   * @returns Script, input values and events, or an error.
   */
  private generatorSetRead(
    args: GeometryScriptGeneratorSetArgs,
    generator: GeometryScriptGenerator,
  ): { document: SolidScriptDocument; typed: Record<string, string>; events: SolidScriptEvent[] } | string {
    if (args.placement !== undefined && !GEOMETRY_SCRIPT_PLACEMENTS.includes(args.placement))
      return `placement must be one of ${GEOMETRY_SCRIPT_PLACEMENTS.join(', ')}`;
    const document = this.documentFrom(args, generator);
    if (typeof document === 'string') return document;
    const typed = geometryScriptInputsRead(args.inputs, document, generator.parameters);
    if (typeof typed === 'string') return typed;
    const events = geometryScriptEvents(args, document);
    if (typeof events === 'string') return events;
    return { document, typed, events };
  }

  /**
   * Stores a new script, its input and persistent values and placement as one
   * undo step, keeping the Edit Mode the current script was in.
   *
   * @param generator Generator.
   * @param document New script.
   * @param handled Values the inspector event handlers left.
   * @param placement New placement, when given.
   */
  private generatorStore(
    generator: GeometryScriptGenerator,
    document: SolidScriptDocument,
    handled: GeometryScriptHandled,
    placement: string | undefined,
  ): void {
    const before = ModifierVolume.read(generator.node);
    const patch = {
      [MODIFIER_STACK_SOLID_SCRIPT_KEY]: solidScriptDocumentEditModeAfter(
        solidScriptDocumentNormalize(generator.parameters[MODIFIER_STACK_SOLID_SCRIPT_KEY]),
        document,
      ),
      [MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY]: handled.inputs,
      [MODIFIER_STACK_SOLID_SCRIPT_PERSISTENT_KEY]: handled.persistent,
      ...(placement ? { placement } : {}),
    };
    const after = modifierStackPatch(before, generator.stepId, { parameters: { ...generator.parameters, ...patch } });
    this.host.commandStack.push(new CommandModifierStackSet(generator.node, before, after));
    this.host.refreshAfterWorldMutation();
    this.host.showStatus(`Edited the script of ${generator.node.name}`);
  }

  /**
   * Builds the new script from the current one, a new name and new lines.
   *
   * @param args Set arguments.
   * @param generator Generator, for the current script.
   * @returns Script, or an error.
   */
  private documentFrom(
    args: GeometryScriptGeneratorSetArgs,
    generator: GeometryScriptGenerator,
  ): SolidScriptDocument | string {
    const current = solidScriptDocumentNormalize(generator.parameters[MODIFIER_STACK_SOLID_SCRIPT_KEY]);
    const name = args.name ?? current.name;
    if (args.lines === undefined) return { ...current, name };
    const blocks = geometryScriptLinesRead(args.lines);
    if (typeof blocks === 'string') return blocks;
    return { ...current, name, blocks };
  }

  /**
   * Describes a generator's script.
   *
   * @param generator Generator.
   * @param document Script.
   * @returns Tool data.
   */
  private describe(generator: GeometryScriptGenerator, document: SolidScriptDocument): Record<string, unknown> {
    const values = solidScriptInspectorInputValues(generator.parameters[MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY]);
    const { solids, error } = geometryScriptRun(document, values);
    const layout = solidScriptDocumentInputLayout(document);
    const inputs = geometryScriptInputsDescribe(layout, values);
    const notes = layout.flatMap((item) => (item.kind === 'note' ? [item.text] : []));
    const lines = geometryScriptLinesDescribe(document);
    return {
      objectId: generator.node.uuid,
      name: document.name,
      placement: generator.parameters['placement'],
      lines,
      inputs,
      notes,
      solids,
      error,
    };
  }

  /**
   * Finds a SolidScript generator.
   *
   * @param objectId Generator node id.
   * @returns Generator, or an error.
   */
  private generatorFind(objectId: string): GeometryScriptGenerator | string {
    const node = modifierObjectFind(this.host.worldObject, objectId);
    if (!node || !ModifierVolume.isGenerator(node)) return `No generator ${objectId}`;
    const entry = ModifierVolume.read(node).modifiers[0];
    if (entry?.kind !== MODIFIER_STACK_SOLID_SCRIPT_KIND)
      return `${node.name || objectId} is no SolidScript generator; create one with modifier_generator_create kind ${MODIFIER_STACK_SOLID_SCRIPT_KIND}`;
    return { node, stepId: entry.id, parameters: entry.parameters };
  }
}

/**
 * Describes the inputs of a script for the tools: each with its default, its
 * value, its group and whether its Show Inputs When rules hold.
 *
 * @param layout Inspector layout of the script.
 * @param values Stored input values.
 * @returns Inputs.
 */
function geometryScriptInputsDescribe(
  layout: ReturnType<typeof solidScriptDocumentInputLayout>,
  values: Readonly<Record<string, string>>,
): Record<string, unknown>[] {
  const fallbacks = new Map(
    layout.flatMap((item) => (item.kind === 'input' ? [[item.input.name, item.input.fallback] as const] : [])),
  );
  const valueOf = (name: string): string | undefined => values[name] ?? fallbacks.get(name);
  return layout.flatMap((item) => {
    if (item.kind !== 'input') return [];
    const { fallback, ...input } = item.input;
    const value = values[input.name] ?? fallback;
    return [
      { ...input, default: fallback, value, group: item.group, shown: solidScriptInputRulesHold(item.when, valueOf) },
    ];
  });
}

/**
 * Describes the lines of a script for the tools, each as the listing reads.
 *
 * @param document Script.
 * @returns Lines.
 */
function geometryScriptLinesDescribe(document: SolidScriptDocument): Record<string, unknown>[] {
  const listed = solidScriptDocumentListing(document);
  return document.blocks.map((block, index) => ({
    line: index + 1,
    command: block.command,
    values: block.values,
    listed: listed[index] ?? '',
  }));
}

/**
 * Explains that a tool needs the script editor to be open.
 *
 * @returns Error message.
 */
function geometryScriptEditorClosed(): string {
  return "No script editor is open. Open a script from a Solid Script generator, or use geometry_script_generator_get and geometry_script_generator_set with that generator's objectId.";
}

function geometryScriptInputsRead(
  given: Record<string, unknown> | undefined,
  document: SolidScriptDocument,
  parameters: Record<string, unknown>,
): Record<string, string> | string {
  const inputs = solidScriptInputsList(document.blocks);
  const names = new Set(inputs.map((input) => input.name));
  const stored = solidScriptInspectorInputValues(parameters[MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY]);
  const merged: Record<string, string> = {};
  for (const [name, value] of Object.entries(stored)) if (names.has(name)) merged[name] = value;
  if (given === undefined) return merged;
  if (!given || typeof given !== 'object' || Array.isArray(given))
    return 'inputs must be an object of values by input name';
  for (const [name, value] of Object.entries(given)) {
    if (!names.has(name))
      return `the script has no Input ${name}; inputs: ${[...names].join(', ') || 'none, add an Input line first'}`;
    const text = geometryScriptInputGiven(inputs, name, value);
    if (text.problem !== null) return text.problem;
    merged[name] = text.value;
  }
  return merged;
}

/**
 * Reads one given input value as text and checks the input takes it: a run
 * falls back to the Default for a value it does not take, so a set value is
 * checked here.
 *
 * @param inputs Inputs of the script.
 * @param name Input name, one the script has.
 * @param value Given value.
 * @returns Value as text, or the problem.
 */
function geometryScriptInputGiven(
  inputs: ReturnType<typeof solidScriptInputsList>,
  name: string,
  value: unknown,
): { value: string; problem: string | null } {
  if (!['string', 'number', 'boolean'].includes(typeof value))
    return { value: '', problem: `input ${name} must be a number, text or Yes or No` };
  const text = typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value);
  try {
    solidScriptInputValue(
      inputs.find((input) => input.name === name)!,
      text,
    );
  } catch (error) {
    return { value: text, problem: error instanceof Error ? error.message : String(error) };
  }
  return { value: text, problem: null };
}

/**
 * Lists the inspector events a set causes: a change of each given input, then
 * the press of a button input.
 *
 * @param args Set arguments.
 * @param document New script.
 * @returns Events in order, or an error.
 */
function geometryScriptEvents(
  args: GeometryScriptGeneratorSetArgs,
  document: SolidScriptDocument,
): SolidScriptEvent[] | string {
  const events: SolidScriptEvent[] = Object.keys(args.inputs ?? {}).map((name) => ({ kind: 'input', name }));
  if (args.press === undefined) return events;
  const buttons = solidScriptInputsList(document.blocks)
    .filter((input) => input.type === 'Button')
    .map((input) => input.name);
  if (!buttons.includes(args.press))
    return `${args.press} is not a button input; buttons: ${buttons.join(', ') || 'none, add an Input of type button'}`;
  return [...events, { kind: 'button', name: args.press }];
}

/**
 * Runs the When Input Changes and When Button Pressed blocks of each event,
 * like the inspector: each may change inputs and show messages.
 *
 * @param document Script.
 * @param events Events in order.
 * @param typed Input values with the new ones.
 * @returns Final values, messages and handler mistakes.
 */
function geometryScriptHandle(
  document: SolidScriptDocument,
  events: readonly SolidScriptEvent[],
  typed: Readonly<Record<string, string>>,
  persistent: Readonly<Record<string, unknown>>,
): GeometryScriptHandled {
  const result: GeometryScriptHandled = {
    inputs: { ...typed },
    persistent: { ...persistent },
    notices: [],
    errors: [],
  };
  for (const event of events) {
    const handled = solidScriptProgramHandle(document, event, result.inputs, result.persistent);
    Object.assign(result.inputs, handled.inputs);
    for (const key of handled.removed) delete result.inputs[key];
    result.persistent = solidScriptPersistentRecordApply(
      result.persistent,
      handled.persistent,
      handled.persistentRemoved,
    );
    result.notices.push(...handled.notices);
    if (handled.error) result.errors.push(handled.error.message);
  }
  return result;
}

/**
 * Runs a script to count its solids and find its first error.
 *
 * @param document Script.
 * @param inputs Values of its Input lines.
 * @returns Solid count and error text, empty without an error.
 */
function geometryScriptRun(
  document: SolidScriptDocument,
  inputs: Readonly<Record<string, string>>,
): { solids: number; error: string } {
  try {
    return { solids: solidScriptProgramEvaluate(document, { inputs, context: 'assistant' }).steps.length, error: '' };
  } catch (thrown) {
    return { solids: 0, error: solidScriptErrorText(thrown) };
  }
}
