import { solidScriptDocumentActiveLines } from '@/solid_script/document/solid_script_document_active.js';

/** Blocks an Else may split: If and If Used As. */
const SOLID_SCRIPT_ELSE_PARENTS: ReadonlySet<string> = new Set(['if', 'if_used_as']);

/** How a line shapes the block structure, as its command declares. */
export type SolidScriptBlockNesting = 'open' | 'continue' | 'close' | 'none';

/** What the block tree needs to know about a command. */
export interface SolidScriptTreeCommand {
  /** Visible name, for messages. */
  readonly label: string;
  /** How the line shapes the block structure. */
  readonly nesting: SolidScriptBlockNesting;
  /** False for lines that do nothing when run, such as notes and blank lines. */
  readonly runs: boolean;
}

/** One line of a script ready to run, with the lines inside its block. */
export interface SolidScriptBlockNode<Command extends SolidScriptTreeCommand> {
  /** 1-based line number in the script. */
  line: number;
  /** Command of the line. */
  command: Command;
  /** Stored values of the line. */
  values: Readonly<Record<string, string>>;
  /** Lines up to its End, or up to its Else when it has one. */
  children: SolidScriptBlockNode<Command>[];
  /** Lines between its Else and End, or null without an Else. */
  otherwise: SolidScriptBlockNode<Command>[] | null;
}

/** One stored line. */
export interface SolidScriptTreeLine {
  command: string;
  values: Readonly<Record<string, string>>;
  /** True for a line turned off: it and the lines of its block do not run. */
  off?: boolean;
}

/** Blocks being arranged: the top-level lines and the blocks still open. */
interface SolidScriptBlockTreeBuilding<Command extends SolidScriptTreeCommand> {
  top: SolidScriptBlockNode<Command>[];
  open: { node: SolidScriptBlockNode<Command>; id: string }[];
}

/**
 * Adds one line to the blocks being arranged: an End closes the open block, an
 * Else starts the other lines of an If, and any other line goes into the open
 * block, opening its own when it has an End.
 *
 * @param tree Blocks being arranged.
 * @param command Command of the line.
 * @param stored Stored line.
 * @param line Line number, from 1.
 */
function solidScriptBlockTreeAdd<Command extends SolidScriptTreeCommand>(
  tree: SolidScriptBlockTreeBuilding<Command>,
  command: Command,
  stored: SolidScriptTreeLine,
  line: number,
): void {
  const { open } = tree;
  if (command.nesting === 'close') {
    if (!open.pop()) throw new Error(`line ${line}: this End has no block above it to close; remove it`);
    return;
  }
  const parent = open[open.length - 1];
  if (command.nesting === 'continue') {
    if (!parent || !SOLID_SCRIPT_ELSE_PARENTS.has(parent.id) || parent.node.otherwise)
      throw new Error(`line ${line}: ${command.label} must follow the lines of an If, before its End`);
    parent.node.otherwise = [];
    return;
  }
  const node: SolidScriptBlockNode<Command> = { line, command, values: stored.values, children: [], otherwise: null };
  if (command.runs) (parent ? (parent.node.otherwise ?? parent.node.children) : tree.top).push(node);
  if (command.nesting === 'open') open.push({ node, id: stored.command });
}

/**
 * Arranges the lines of a script into blocks by their End and Else lines. A
 * stray End, an Else outside an If, a missing End or an unknown command stops
 * the script before anything runs, at the line in question. Lines turned off,
 * End and Else too, are left out, so the lines inside an off block run without
 * it and an off Function or Part is never defined.
 *
 * @param lines Stored lines.
 * @param find Looks up the command of a line.
 * @returns Top-level lines.
 */
export function solidScriptBlockTree<Command extends SolidScriptTreeCommand>(
  lines: readonly SolidScriptTreeLine[],
  find: (id: string) => Command | undefined,
): SolidScriptBlockNode<Command>[] {
  const tree: SolidScriptBlockTreeBuilding<Command> = { top: [], open: [] };
  for (const { block: stored, line: index } of solidScriptDocumentActiveLines(lines)) {
    const command = find(stored.command);
    if (!command) throw new Error(`line ${index + 1}: this editor does not know the command "${stored.command}"`);
    solidScriptBlockTreeAdd(tree, command, stored, index + 1);
  }
  const { top, open } = tree;
  const unclosed = open.pop();
  if (unclosed)
    throw new Error(
      `line ${unclosed.node.line}: ${unclosed.node.command.label} has no End; add an End below the lines it should apply to`,
    );
  return top;
}
