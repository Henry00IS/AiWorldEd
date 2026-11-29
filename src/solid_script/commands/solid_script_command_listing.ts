import { solidScriptFunctionInputs } from '@/solid_script/language/solid_script_function_inputs.js';
import { solidScriptFieldIsVariable } from '@/solid_script/language/solid_script_field.js';

/**
 * What one piece of a listed line is: the command name, a connecting word, a
 * configured value, a variable or the text of a note.
 */
export type SolidScriptListingKind = 'name' | 'word' | 'value' | 'variable' | 'note';

/** One piece of a line in the script listing. */
export interface SolidScriptListingPart {
  /** What the piece is, for its colour. */
  kind: SolidScriptListingKind;
  /** Shown text, spacing included. */
  text: string;
  /** True when this value is worked out once per element. */
  each?: boolean;
}

/** Reads the configured values of a line for its listing. */
export interface SolidScriptListingValues {
  /**
   * Returns a value as the listing shows it: a lone variable in square
   * brackets, a text in its double quotes, anything else in single quotes.
   */
  value: (key: string) => SolidScriptListingPart;
  /** Returns a name the line defines, such as a counter, in square brackets. */
  variable: (key: string) => SolidScriptListingPart;
  /** Returns a value as plain text. */
  text: (key: string) => string;
  /** Returns a value exactly as stored, spaces and all, on one line. */
  raw: (key: string) => string;
  /** Returns whether a switch is on. */
  on: (key: string) => boolean;
  /** Returns whether a value differs from its default. */
  changed: (key: string) => boolean;
}

/** A piece of a listing, a connecting word, or nothing for a skipped option. */
export type SolidScriptListingPiece = SolidScriptListingPart | string | null | false;

/**
 * Writes the listing of one line from its values. The first piece is the
 * command name; the listing keeps two spaces between it and the rest.
 */
export type SolidScriptListingWrite = (read: SolidScriptListingValues) => SolidScriptListingPiece[];

/** Mark a Note line starts with. */
export const SOLID_SCRIPT_LISTING_NOTE = '***';

/**
 * Writes a Note line: the mark, then the note text exactly as typed, without
 * quotes, such as *** Hello.
 *
 * @param text Note text.
 * @returns Line text.
 */
export function solidScriptListingNote(text: string): string {
  return text === '' ? SOLID_SCRIPT_LISTING_NOTE : `${SOLID_SCRIPT_LISTING_NOTE} ${text}`;
}

/**
 * Formats a configured value as typed: a lone variable as [Name], anything else
 * in single quotes.
 *
 * @param text Field text.
 * @returns Listing piece.
 */
export function solidScriptListingValue(text: string): SolidScriptListingPart {
  if (solidScriptFieldIsVariable(text)) return { kind: 'variable', text: text.trim().replace(/\s+/g, '') };
  return { kind: 'value', text: `'${text}'` };
}

/**
 * Builds a listing from the command name and the rest of the line, with one
 * space where two pieces meet.
 *
 * @param name Command name as listed.
 * @param rest Remaining pieces; strings become connecting words.
 * @returns Listing pieces.
 */
export function solidScriptListingBuild(
  name: string,
  rest: readonly SolidScriptListingPiece[],
): SolidScriptListingPart[] {
  const parts: SolidScriptListingPart[] = [{ kind: 'name', text: name }];
  for (const piece of rest) {
    if (piece === null || piece === false || piece === '') continue;
    const part = typeof piece === 'string' ? { kind: 'word' as const, text: piece } : { ...piece };
    const previous = parts[parts.length - 1]!;
    if (previous.kind === 'name' && !/^\s/.test(part.text)) previous.text += ' ';
    // One space where two pieces meet: a connecting word gives up its own.
    if (previous.text.endsWith(' ') && part.text.startsWith(' ')) {
      if (part.kind === 'word') part.text = part.text.trimStart();
      else if (previous.kind === 'word' || previous.kind === 'name') previous.text = previous.text.trimEnd();
    }
    if (part.text !== '') parts.push(part);
  }
  return parts;
}

/**
 * Joins the options of a line in brackets, such as "(Anchor 'Center, Bottom,
 * Center', Top Scale '[1, 1]')", or nothing when every option is at its
 * default.
 *
 * @param options Option pieces; empty entries are skipped.
 * @returns Pieces of the bracket, starting with a space.
 */
export function solidScriptListingOptions(
  options: readonly (SolidScriptListingPiece[] | null | false)[],
): SolidScriptListingPiece[] {
  const shown = options.filter((option): option is SolidScriptListingPiece[] => Array.isArray(option));
  if (shown.length === 0) return [];
  const pieces: SolidScriptListingPiece[] = [' ('];
  shown.forEach((option, index) => pieces.push(...(index > 0 ? [', '] : []), ...option));
  pieces.push(')');
  return pieces;
}

/**
 * Lists the inputs of a Function in words, such as " with inputs w, d", or
 * nothing when it takes none.
 *
 * @param names Comma separated input names.
 * @returns Pieces.
 */
export function solidScriptListingInputs(names: string): SolidScriptListingPiece[] {
  const shown = solidScriptFunctionInputs(names);
  if (shown.length === 0) return [];
  return [shown.length === 1 ? ' With Input ' : ' With Inputs ', solidScriptListingValue(names.trim())];
}

/**
 * Joins listing pieces into the shown line.
 *
 * @param parts Listing pieces.
 * @returns Line text.
 */
export function solidScriptListingText(parts: readonly SolidScriptListingPart[]): string {
  return parts.map((part) => part.text).join('');
}

/**
 * The Where and Of of a line's listing, each left out when empty.
 *
 * @param read Line values.
 * @returns Pieces.
 */
export function solidScriptListingOf(read: SolidScriptListingValues): SolidScriptListingPiece[] {
  return [
    ...(read.text('where').trim() === '' ? [] : [' Where ', read.value('where')]),
    ...(read.text('of') === '' ? [] : [' Of ', read.value('of')]),
  ];
}
