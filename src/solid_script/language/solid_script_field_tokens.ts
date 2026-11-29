import { SolidScriptFieldTokenizer } from './solid_script_field_tokenizer.js';
import { solidScriptFunctionKey, solidScriptNameKey } from './solid_script_name_key.js';

/**
 * What one piece of field text is, for its colour: plain text, a bracket, a
 * name of the script, a Function's own $Local. name, a $Persistent. name, a
 * built-in value, a function call, a number, a "text", an operator or a word
 * such as true.
 */
export type SolidScriptFieldTokenKind =
  | 'text'
  | 'bracket'
  | 'name'
  | 'local'
  | 'persistent'
  | 'system'
  | 'function'
  | 'number'
  | 'string'
  | 'operator'
  | 'keyword';

/** One piece of field text. */
export interface SolidScriptFieldToken {
  /** What it is. */
  kind: SolidScriptFieldTokenKind;
  /** Index of its first character. */
  from: number;
  /** Index after its last character. */
  to: number;
  /** Index of the matching bracket token, or -1. */
  pair: number;
  /**
   * True for a name or call whose existence can be checked: [Name] or
   * Spot(...).
   */
  checked: boolean;
}

/** How text outside brackets reads: as plain text, or as a whole formula. */
export type SolidScriptFieldTokenStart = 'text' | 'formula';

/**
 * Splits field text into pieces the way fields read it: [name] and [=formula]
 * brackets that nest, $ keeping a following $, [ or ] as typed, and inside a
 * formula, and inside a list in brackets a formula reads, numbers, "texts",
 * names, calls and operators. Each bracket knows its partner, so the editor can
 * show which ones the caret is inside. Broken text still splits; what cannot be
 * read stays plain.
 *
 * @param text Field text.
 * @param start How the text outside brackets reads: as plain text, as in a
 *   field, or as a formula, as in a condition or the formula window.
 * @returns Pieces in order, covering the whole text.
 */
export function solidScriptFieldTokens(
  text: string,
  start: SolidScriptFieldTokenStart = 'text',
): SolidScriptFieldToken[] {
  return new SolidScriptFieldTokenizer(text, start).read();
}

/**
 * Finds the brackets the caret is inside, every level of them, with their
 * partners.
 *
 * @param tokens Pieces of the field.
 * @param caret Caret index.
 * @returns Token indexes of the brackets around the caret.
 */
export function solidScriptFieldBracketsAround(tokens: readonly SolidScriptFieldToken[], caret: number): number[] {
  const around: number[] = [];
  tokens.forEach((token, index) => {
    if (token.kind !== 'bracket' || (token.pair !== -1 && token.pair < index)) return;
    const partner = tokens[token.pair];
    if (token.to <= caret && (!partner || caret <= partner.from)) around.push(index, ...(partner ? [token.pair] : []));
  });
  return around;
}

/**
 * Returns what a checked name or call is looked up by: the name's key without a
 * vector part such as .X, or a Function's key followed by ().
 *
 * @param text Field text.
 * @param token Piece of it.
 * @returns Key, or null for pieces that are not checked.
 */
export function solidScriptFieldTokenKey(text: string, token: SolidScriptFieldToken): string | null {
  if (!token.checked) return null;
  const written = text.slice(token.from, token.to);
  if (token.kind === 'function') return `${solidScriptFunctionKey(written)}()`;
  // A member such as Face.Center or Points.Count is checked by the name it starts with.
  if (token.kind === 'local') return solidScriptNameKey(written.split('.').slice(0, 2).join('.'));
  return token.kind === 'name' ? solidScriptNameKey(written.split('.')[0]!) : null;
}
