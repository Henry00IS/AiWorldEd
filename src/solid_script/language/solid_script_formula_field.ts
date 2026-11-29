import {
  solidScriptFieldArguments,
  solidScriptFieldPieces,
  solidScriptFieldTrim,
  type SolidScriptFieldKind,
  type SolidScriptFieldPiece,
} from './solid_script_field.js';
import {
  SOLID_SCRIPT_FORMULA_NUMBER,
  solidScriptFormulaFromPlain,
  solidScriptFormulaTextLiteral,
  solidScriptFormulaTextQuote,
  solidScriptFormulaToPlain,
} from './solid_script_formula_plain.js';
import { SolidScriptFormulaSource } from './solid_script_formula_source.js';

/**
 * How a block input shows what it holds: a vector, a text, a variable or any
 * formula.
 */
export type SolidScriptFormulaInputKind = 'vector' | 'text' | 'variable' | 'any';

/** A variable name as typed without brackets, such as Width or $Face.Center. */
const SOLID_SCRIPT_FORMULA_NAME = /^\$?[A-Za-z_][\w.]*$/;

/** A Vector call, such as Vector(0, 1, 0). */
const SOLID_SCRIPT_FORMULA_VECTOR_CALL = /^Vector\s*\(([\s\S]*)\)$/i;

/**
 * Tells whether text is a variable name as typed without brackets, such as
 * Width or $Face.Center.
 *
 * @param text Text.
 * @returns True for a name.
 */
export function solidScriptFormulaIsName(text: string): boolean {
  return SOLID_SCRIPT_FORMULA_NAME.test(text.trim());
}

/** Problem of field text the blocks cannot open. */
export const SOLID_SCRIPT_FORMULA_PLAIN_TEXT =
  'This field holds plain text, not a formula. Blocks open a formula, such as [=[Width] * 2].';

/**
 * Returns the one bracketed part field text is made of, with blank text around
 * it allowed.
 *
 * @param text Field text.
 * @returns Part, or null when the text is anything else.
 */
function solidScriptFormulaLone(text: string): Extract<SolidScriptFieldPiece, { kind: 'group' }> | null {
  try {
    const pieces = solidScriptFieldPieces(text).filter((piece) => piece.kind === 'group' || piece.text.trim() !== '');
    const only = pieces[0];
    return pieces.length === 1 && only?.kind === 'group' ? only : null;
  } catch {
    return null;
  }
}

/**
 * Returns the formula inside text that is one [=formula] alone.
 *
 * @param text Field text.
 * @returns Formula, or null when the text is not one [=formula].
 */
export function solidScriptFormulaUnwrap(text: string): string | null {
  const lone = solidScriptFormulaLone(text);
  if (!lone) return null;
  const inner = text.slice(lone.from + 1, lone.to - 1);
  return inner.trimStart().startsWith('=') ? inner.slice(inner.indexOf('=') + 1) : null;
}

/**
 * Takes the formula out of stored field text: a condition is a formula as a
 * whole, or one [=formula] from an older line; any other field holds one
 * [=formula], one [Name], a number, nothing, or plain text that
 * solidScriptFormulaFromPlain turns into a formula, such as Subtractive, 2, 2,
 * 2 or Hi [Name].
 *
 * @param kind How the field reads its text.
 * @param stored Stored field text.
 * @returns Formula.
 * @throws Error when the field holds plain text.
 */
export function solidScriptFormulaBody(kind: SolidScriptFieldKind, stored: string): string {
  if (kind === 'condition') return solidScriptFormulaUnwrap(stored) ?? stored;
  const text = solidScriptFieldTrim(stored);
  if (text === '' || SOLID_SCRIPT_FORMULA_NUMBER.test(text) || solidScriptFormulaLone(text))
    return solidScriptFormulaUnwrap(text) ?? text;
  const formula = solidScriptFormulaFromPlain(kind, text);
  if (formula === null) throw new Error(SOLID_SCRIPT_FORMULA_PLAIN_TEXT);
  return formula;
}

/**
 * Stores a formula as field text. Text whose formula did not change stays as it
 * was; a condition keeps the formula as is; a plain value is written plain,
 * such as Subtractive for "Subtractive" or 2, 2, 2 for [2, 2, 2]; any other
 * formula is wrapped in [= ] unless it already is one bracketed part, so
 * [=[=…]] never happens.
 *
 * @param kind How the field reads its text.
 * @param body Formula.
 * @param stored Field text before.
 * @returns Field text.
 */
export function solidScriptFormulaStore(kind: SolidScriptFieldKind, body: string, stored: string): string {
  if (solidScriptFormulaBodyOr(kind, stored) === body) return stored;
  if (kind === 'condition') return body;
  const text = body.trim();
  const plain = solidScriptFormulaToPlain(kind, text);
  if (plain !== null) return plain;
  if (text === '' || SOLID_SCRIPT_FORMULA_NUMBER.test(text) || solidScriptFormulaLone(text)) return text;
  return `[=${text}]`;
}

/**
 * Takes the formula out of stored field text, or gives null for plain text.
 *
 * @param kind How the field reads its text.
 * @param stored Stored field text.
 * @returns Formula, or null.
 */
export function solidScriptFormulaBodyOr(kind: SolidScriptFieldKind, stored: string): string | null {
  try {
    return solidScriptFormulaBody(kind, stored);
  } catch {
    return null;
  }
}

/**
 * Reads a formula that is one text in double quotes as that text.
 *
 * @param formula Formula, trimmed.
 * @returns Text, or null for any other formula.
 */
function solidScriptFormulaQuoted(formula: string): string | null {
  if (!formula.startsWith('"')) return null;
  try {
    const string = SolidScriptFormulaSource.read(formula).tree.kind === 'string';
    return string ? solidScriptFormulaTextLiteral(formula.slice(1, -1)) : null;
  } catch {
    return null;
  }
}

/**
 * Shows the formula of a text input the way it is typed: a text such as "Top"
 * or "" as what is inside the quotes, Top or nothing, one [Name] as it is, and
 * any other formula as [=formula].
 *
 * @param formula Formula, trimmed.
 * @returns Shown text.
 */
function solidScriptFormulaTextShown(formula: string): string {
  const quoted = solidScriptFormulaQuoted(formula);
  if (quoted !== null) return quoted;
  if (formula === '' || (solidScriptFormulaLone(formula) && !formula.startsWith('[='))) return formula;
  return `[=${formula}]`;
}

/**
 * Turns typed text of a text input into its formula: [=formula] gives its
 * formula, one [Name] stays as it is, nothing stays nothing and any other text
 * is put in quotes as it is, spaces and all.
 *
 * @param shown Typed text.
 * @returns Formula.
 */
function solidScriptFormulaTextTyped(shown: string): string {
  const unwrapped = solidScriptFormulaUnwrap(shown);
  if (unwrapped !== null) return unwrapped.trim();
  if (shown === '' || solidScriptFormulaLone(shown.trim())) return shown.trim();
  return solidScriptFormulaTextQuote(shown);
}

/**
 * Turns the text of a Text block into its formula: the text exactly as typed,
 * brackets, $ and spaces too, in quotes; nothing is the empty text "".
 *
 * @param shown Typed text.
 * @returns Formula.
 */
export function solidScriptFormulaTextBlock(shown: string): string {
  return solidScriptFormulaTextQuote(shown);
}

/**
 * Shows the formula of a block input the way it is typed: a vector such as [5,
 * 7, 2] or Vector(5, 7, 2) as 5, 7, 2, Vector(1, 2) as 1, 2, and a text such as
 * "Top" as Top.
 *
 * @param kind What the input holds.
 * @param formula Formula of the input.
 * @returns Shown text.
 */
export function solidScriptFormulaShown(kind: SolidScriptFormulaInputKind, formula: string): string {
  const text = formula.trim();
  if (kind === 'text') return solidScriptFormulaTextShown(text);
  if (kind === 'variable')
    return solidScriptFormulaReference(text) ?? (solidScriptFormulaIsName(text) ? `[${text}]` : text);
  const lone = solidScriptFormulaLone(text);
  if (kind !== 'vector') return text;
  const inner = lone ? text.slice(lone.from + 1, lone.to - 1) : SOLID_SCRIPT_FORMULA_VECTOR_CALL.exec(text)?.[1];
  const parts = inner === undefined ? [] : solidScriptFieldArguments(inner);
  const numbers = parts.every((part) => SOLID_SCRIPT_FORMULA_NUMBER.test(part));
  const size = parts.length === 3 || parts.length === 2;
  return size && (numbers || !lone) && parts.every(solidScriptFormulaPlainPart) ? parts.join(', ') : text;
}

/**
 * Reads a lone reference to a variable or value, such as [Width] or
 * [$Face.Parent], in the one form a Variable field shows and stores it.
 *
 * @param formula Formula part.
 * @returns The reference in brackets, or null for anything else.
 */
export function solidScriptFormulaReference(formula: string): string | null {
  const text = formula.trim();
  const lone = solidScriptFormulaLone(text);
  if (!lone || solidScriptFormulaUnwrap(text) !== null) return null;
  const name = text.slice(1, -1).trim();
  return SOLID_SCRIPT_FORMULA_NAME.test(name) ? `[${name}]` : null;
}

/**
 * Tells whether a part of a vector is a number or a [Name], which reads the
 * same in brackets and in Vector().
 *
 * @param part Part, trimmed.
 * @returns True for a plain part.
 */
function solidScriptFormulaPlainPart(part: string): boolean {
  return SOLID_SCRIPT_FORMULA_NUMBER.test(part) || (solidScriptFormulaLone(part) !== null && !part.startsWith('[='));
}

/**
 * Tells whether one comma-separated piece of typed text is a whole value, not
 * empty and not cut inside a call, such as 1 but not Vector(0.
 *
 * @param part Piece.
 * @returns True when whole.
 */
function solidScriptFormulaTypedPart(part: string): boolean {
  return part !== '' && part.split('(').length === part.split(')').length;
}

/**
 * Turns typed text of a block input into its formula: one [=formula] gives its
 * formula, three values give [5, 7, 2] or Vector(…), two in a Vector Vector(…),
 * words where a text goes are put in quotes and a name where a variable goes in
 * brackets.
 *
 * @param kind What the input holds.
 * @param shown Typed text.
 * @returns Formula.
 */
export function solidScriptFormulaTyped(kind: SolidScriptFormulaInputKind, shown: string): string {
  if (kind === 'text') return solidScriptFormulaTextTyped(shown);
  const text = (solidScriptFormulaUnwrap(shown) ?? shown).trim();
  if (kind === 'variable' && SOLID_SCRIPT_FORMULA_NAME.test(text)) return `[${text}]`;
  if (solidScriptFormulaLone(text)) return text;
  const parts = solidScriptFieldArguments(text);
  const least = kind === 'vector' ? 2 : 3;
  if (parts.length < least || parts.length > 3 || parts.some((part) => !solidScriptFormulaTypedPart(part))) return text;
  return parts.length === 3 && parts.every((part) => SOLID_SCRIPT_FORMULA_NUMBER.test(part))
    ? `[${parts.join(', ')}]`
    : `Vector(${parts.join(', ')})`;
}
