import { solidScriptCommandFind } from '@/solid_script/commands/solid_script_command_catalog.js';
import { solidScriptBlockCreate, type SolidScriptBlock } from '@/solid_script/document/solid_script_document.js';
import { SOLID_SCRIPT_EDITOR_CLIPBOARD_FORMAT } from '@/solid_script/ui/solid_script_editor_clipboard.js';

/** One line as the tools write it: a command with the values it changes. */
export interface GeometryScriptLineArgs {
  command: string;
  values?: Record<string, string>;
}

/**
 * Turns the lines the tools write into script lines. Accepts a bare list, or
 * the clipboard wrapper {format, lines} from a copied script.
 *
 * @param lines Tool lines, or a clipboard wrapper.
 * @returns Script lines, or an error naming the line.
 */
export function geometryScriptLinesRead(lines: unknown): SolidScriptBlock[] | string {
  const list = geometryScriptLinesUnwrap(lines);
  if (typeof list === 'string') return list;
  const blocks: SolidScriptBlock[] = [];
  for (const [index, line] of list.entries()) {
    const block = geometryScriptLineRead(line as GeometryScriptLineArgs);
    if (typeof block === 'string') return `Line ${index + 1}: ${block}`;
    blocks.push(block);
  }
  return blocks;
}

/**
 * Reads a bare list of lines, or the clipboard wrapper around one.
 *
 * @param lines Tool lines, or a clipboard wrapper.
 * @returns The list of lines, or an error.
 */
function geometryScriptLinesUnwrap(lines: unknown): unknown[] | string {
  if (Array.isArray(lines)) return lines;
  if (!geometryScriptLinesWrapper(lines))
    return `lines must be a list of {command, values} lines, or {format: "${SOLID_SCRIPT_EDITOR_CLIPBOARD_FORMAT}", lines: [...]}`;
  const body = lines as { format?: unknown; lines?: unknown };
  if (body.format !== undefined && body.format !== SOLID_SCRIPT_EDITOR_CLIPBOARD_FORMAT)
    return `format must be ${SOLID_SCRIPT_EDITOR_CLIPBOARD_FORMAT}`;
  if (!Array.isArray(body.lines)) return 'lines must be a list of {command, values} lines';
  return body.lines;
}

/**
 * Returns whether a value looks like a clipboard wrapper around script lines.
 *
 * @param lines Value.
 * @returns True when it is an object with a lines or format field.
 */
function geometryScriptLinesWrapper(lines: unknown): lines is object {
  return !!lines && typeof lines === 'object' && !Array.isArray(lines);
}

/**
 * Turns one tool line into a script line.
 *
 * @param line Tool line.
 * @returns Script line, or an error.
 */
function geometryScriptLineRead(line: GeometryScriptLineArgs): SolidScriptBlock | string {
  const command = typeof line?.command === 'string' ? solidScriptCommandFind(line.command) : undefined;
  if (!command) return `unknown command ${String(line?.command)}; see geometry_script_command_list`;
  const known = new Set(command.parameters.map((parameter) => parameter.key));
  const unknown = Object.keys(line.values ?? {}).filter((key) => !known.has(key));
  if (unknown.length > 0) return `${command.id} has no value ${unknown.join(', ')}`;
  return solidScriptBlockCreate(
    command.id,
    Object.fromEntries(Object.entries(line.values ?? {}).map(([key, value]) => [key, String(value)])),
  );
}
