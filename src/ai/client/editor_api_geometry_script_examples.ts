import type { McpToolResult } from '@/ai/shared/mcp_protocol_types.js';
import {
  SOLID_SCRIPT_EXAMPLES,
  solidScriptExampleLineCount,
  type SolidScriptExample,
} from '@/solid_script/examples/solid_script_examples.js';
import type { SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { failResult, okResult } from './editor_api_result.js';

/**
 * Lists the built-in Solid Script examples, from the same catalog the Examples
 * window shows.
 *
 * @returns Examples with their names, groups and summaries, without lines.
 */
export function geometryScriptExampleList(): McpToolResult {
  const examples = SOLID_SCRIPT_EXAMPLES.map(geometryScriptExampleSummary);
  return okResult(`${examples.length} examples`, { examples });
}

/**
 * Returns one built-in example, including its command lines.
 *
 * @param name Example id or name, such as doorway or Icosphere.
 * @returns The example, or an error when none matches.
 */
export function geometryScriptExampleGet(name: unknown): McpToolResult {
  const text = typeof name === 'string' ? name.trim() : '';
  if (!text) return failResult('example must be an example id or name, such as doorway or Icosphere');
  const example = geometryScriptExampleNamed(text);
  if (!example) return failResult(`unknown example ${text}; see geometry_script_example_list`);
  return okResult(example.name, geometryScriptExampleDetail(example));
}

/**
 * Finds an example by its id or by its name, ignoring case.
 *
 * @param name Id or name.
 * @returns Example, or undefined when none matches.
 */
function geometryScriptExampleNamed(name: string): SolidScriptExample | undefined {
  const folded = name.toLowerCase();
  return SOLID_SCRIPT_EXAMPLES.find(
    (example) => example.id.toLowerCase() === folded || example.name.toLowerCase() === folded,
  );
}

/**
 * Describes an example without its lines, for the list.
 *
 * @param example Example.
 * @returns Summary data.
 */
function geometryScriptExampleSummary(example: SolidScriptExample): Record<string, unknown> {
  return {
    id: example.id,
    name: example.name,
    group: example.group,
    summary: example.summary,
    lineCount: solidScriptExampleLineCount(example),
    uses: example.uses ?? { generator: true, modifier: false },
  };
}

/**
 * Describes an example with its command lines.
 *
 * @param example Example.
 * @returns Example data.
 */
function geometryScriptExampleDetail(example: SolidScriptExample): Record<string, unknown> {
  return {
    ...geometryScriptExampleSummary(example),
    lines: example.lines.map(geometryScriptExampleLineOf),
    port: example.port,
    modifier: example.modifier ?? null,
  };
}

/**
 * Describes one example line as the tools write it.
 *
 * @param line Example line.
 * @returns Line data.
 */
function geometryScriptExampleLineOf(line: SolidScriptLine): Record<string, unknown> {
  return { command: line.command, values: line.values ?? {} };
}
