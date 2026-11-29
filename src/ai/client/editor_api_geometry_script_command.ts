import type { McpToolResult } from '@/ai/shared/mcp_protocol_types.js';
import { SEARCH_FUZZY_NONE } from '@/ui/search/search_fuzzy.js';
import { SearchFuzzyEntry } from '@/ui/search/search_fuzzy_entry.js';
import { solidScriptCommandFind, solidScriptCommands } from '@/solid_script/commands/solid_script_command_catalog.js';
import type {
  SolidScriptCommand,
  SolidScriptCommandParameter,
  SolidScriptCommandWord,
} from '@/solid_script/commands/solid_script_command.js';
import { failResult, okResult } from './editor_api_result.js';

/**
 * Lists every Solid Script command from the live palette catalog.
 *
 * @returns Commands with their fields, help and an example line.
 */
export function geometryScriptCommandList(): McpToolResult {
  const commands = solidScriptCommands.map(geometryScriptCommandOf);
  return okResult(`${commands.length} commands`, { commands });
}

/**
 * Returns one or more commands by id or label.
 *
 * @param names A command id or label, or a list of them.
 * @returns The matching commands, and any names that were not found.
 */
export function geometryScriptCommandGet(names: unknown): McpToolResult {
  const wanted = geometryScriptCommandNames(names);
  if (typeof wanted === 'string') return failResult(wanted);
  const found: Record<string, unknown>[] = [];
  const missing: string[] = [];
  for (const name of wanted) {
    const command = geometryScriptCommandNamed(name);
    if (command) found.push(geometryScriptCommandOf(command));
    else missing.push(name);
  }
  if (found.length === 0)
    return failResult(`${geometryScriptCommandMissingText(missing)}; see geometry_script_command_search`);
  return okResult(geometryScriptCommandGetMessage(found.length, missing), { commands: found, missing });
}

/**
 * Describes how many commands were found, and names any that were not.
 *
 * @param found How many commands were found.
 * @param missing Names that were not found.
 * @returns Result message.
 */
function geometryScriptCommandGetMessage(found: number, missing: readonly string[]): string {
  const counted = `${found} command${found === 1 ? '' : 's'}`;
  return missing.length === 0 ? counted : `${counted}; ${geometryScriptCommandMissingText(missing)}`;
}

/**
 * Names the commands that were not found.
 *
 * @param missing Names that were not found.
 * @returns Message.
 */
function geometryScriptCommandMissingText(missing: readonly string[]): string {
  return `unknown command${missing.length === 1 ? '' : 's'} ${missing.join(', ')}`;
}

/**
 * Finds commands whose names or help match a search.
 *
 * @param query Words to search for.
 * @returns Matching commands, best first.
 */
export function geometryScriptCommandSearch(query: unknown): McpToolResult {
  const text = typeof query === 'string' ? query.trim() : '';
  if (!text) return failResult('query needs some words to search for, such as scatter or Project UVs');
  const commands = geometryScriptCommandsMatching(text).map(geometryScriptCommandOf);
  return okResult(`${commands.length} command${commands.length === 1 ? '' : 's'}`, { commands });
}

/**
 * Lists the commands that match a search, best first.
 *
 * @param query Words to search for.
 * @returns Matching commands.
 */
function geometryScriptCommandsMatching(query: string): SolidScriptCommand[] {
  const scores = SearchFuzzyEntry.scoreList(query, solidScriptCommands.map(geometryScriptCommandSearchText));
  return solidScriptCommands
    .map((command, index) => ({ command, score: scores[index] ?? SEARCH_FUZZY_NONE }))
    .filter((entry) => entry.score > SEARCH_FUZZY_NONE)
    .sort((left, right) => right.score - left.score)
    .map((entry) => entry.command);
}

/**
 * Builds the searchable text of a command: its names, group and help.
 *
 * @param command Command.
 * @returns Names and other text.
 */
function geometryScriptCommandSearchText(command: SolidScriptCommand): { names: string[]; details: string } {
  return {
    names: [command.label, command.id],
    details: `${command.category} ${command.description} ${command.manual}`.toLowerCase(),
  };
}

/**
 * Reads the command names a get was given.
 *
 * @param names A name or a list of names.
 * @returns Trimmed names, or an error.
 */
function geometryScriptCommandNames(names: unknown): string[] | string {
  if (typeof names === 'string') return geometryScriptCommandNameList([names]);
  if (Array.isArray(names)) return geometryScriptCommandNameList(names);
  return 'commands must be a command id or label, or a list of them';
}

/**
 * Reads a list of command names.
 *
 * @param names Names.
 * @returns Trimmed names, or an error when any is empty or not text.
 */
function geometryScriptCommandNameList(names: readonly unknown[]): string[] | string {
  const text = names.map((name) => (typeof name === 'string' ? name.trim() : ''));
  if (text.length === 0 || text.some((name) => !name))
    return 'commands must be a command id or label, or a list of them';
  return text;
}

/**
 * Finds a command by its id or by its label, ignoring case.
 *
 * @param name Id or label.
 * @returns Command, or undefined when none matches.
 */
function geometryScriptCommandNamed(name: string): SolidScriptCommand | undefined {
  const folded = name.toLowerCase();
  return solidScriptCommandFind(name) ?? solidScriptCommands.find((command) => command.label.toLowerCase() === folded);
}

/**
 * Describes one command for the tools: its fields, help and an example line.
 *
 * @param command Command.
 * @returns Command data.
 */
export function geometryScriptCommandOf(command: SolidScriptCommand): Record<string, unknown> {
  return {
    id: command.id,
    label: command.label,
    category: command.category,
    description: command.description,
    nesting: command.nesting,
    inPalette: command.inPalette,
    parameters: command.parameters.map(geometryScriptCommandParameterOf),
    manual: command.manual,
    stops: command.stops,
    example: {
      command: command.id,
      values: command.valuesDefault(),
      listed: command.listingText(command.valuesDefault()),
    },
  };
}

/**
 * Describes one field, including the words it takes and the kinds it accepts.
 *
 * @param parameter Field.
 * @returns Field data.
 */
function geometryScriptCommandParameterOf(parameter: SolidScriptCommandParameter): Record<string, unknown> {
  return {
    key: parameter.key,
    label: parameter.label,
    type: parameter.type,
    default: parameter.default,
    hint: parameter.hint,
    optional: parameter.optional === true,
    words: (parameter.words ?? []).map(geometryScriptCommandWordOf),
    accepts: parameter.accepts === 'Any' ? 'Any' : [...parameter.accepts],
  };
}

/**
 * Describes one word a field takes.
 *
 * @param word Word.
 * @returns Word data.
 */
function geometryScriptCommandWordOf(word: SolidScriptCommandWord): Record<string, unknown> {
  const described = { word: word.word, detail: word.detail };
  return word.gives ? { ...described, gives: word.gives } : described;
}
