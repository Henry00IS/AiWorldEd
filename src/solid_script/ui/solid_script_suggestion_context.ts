import { SolidScriptLexer, type SolidScriptToken } from '@/solid_script/language/solid_script_lexer.js';
import { solidScriptFieldEscapes } from '@/solid_script/language/solid_script_field.js';
import type { SolidScriptSuggestionCall, SolidScriptSuggestionContext } from './solid_script_suggestions.js';

/** What may follow [ while a name is typed. */
const SOLID_SCRIPT_SUGGESTION_BRACKET =
  /^\$?(?:[A-Za-z_][A-Za-z0-9_]*(?:\([^()]*\))?(?:\.[A-Za-z0-9_]*(?:\([^()]*\))?)*)?$/;

/** Name being typed at the end of a formula. */
const SOLID_SCRIPT_SUGGESTION_TAIL = /\$?[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]*)*$/;

/**
 * Finds the brackets still open before the caret, skipping $ escapes.
 *
 * @param before Field text before the caret.
 * @returns Open brackets, innermost last.
 */
export function solidScriptSuggestionBrackets(before: string): { start: number; formula: boolean }[] {
  const open: { start: number; formula: boolean }[] = [];
  for (let index = 0; index < before.length; index++) {
    const char = before[index];
    if (solidScriptFieldEscapes(before, index)) index += 1;
    else if (char === '[') open.push({ start: index, formula: before[index + 1] === '=' });
    else if (char === ']') open.pop();
  }
  return open;
}

/**
 * Finds the call a formula's caret is in from its tokens.
 *
 * @param tokens Tokens of the formula before the caret.
 * @returns Call, or null outside calls and inside [ ] or { }.
 */
function solidScriptSuggestionCallFind(tokens: readonly SolidScriptToken[]): SolidScriptSuggestionCall | null {
  const frames: (SolidScriptSuggestionCall | null)[] = [];
  tokens.forEach((token, index) => {
    if (token.kind !== 'symbol') return;
    const previous = tokens[index - 1];
    if (token.text === '(') frames.push(previous?.kind === 'identifier' ? { name: previous.text, argument: 0 } : null);
    else if (token.text === '[' || token.text === '{') frames.push(null);
    else if (token.text === ')' || token.text === ']' || token.text === '}') frames.pop();
    else if (token.text === ',') {
      const frame = frames.at(-1);
      if (frame) frame.argument += 1;
    }
  });
  return frames.at(-1) ?? null;
}

/**
 * Finds the call around a spot of a formula.
 *
 * @param formula Formula text before the spot.
 * @returns Call, or null outside calls or when the text cannot be read.
 */
function solidScriptSuggestionCallAt(formula: string): SolidScriptSuggestionCall | null {
  try {
    return solidScriptSuggestionCallFind(new SolidScriptLexer(formula).tokenize().slice(0, -1));
  } catch {
    return null;
  }
}

/**
 * Reads the word under the caret of a condition or Where field as if it were
 * written inside [= ], so comparisons can offer declared choice words.
 *
 * @param text Field text.
 * @param caret Caret index.
 * @returns Context, shifted back to the field text, or null.
 */
function solidScriptSuggestionPhraseContext(text: string, caret: number): SolidScriptSuggestionContext | null {
  const inner = solidScriptSuggestionContext(`[=${text}`, caret + 2, false);
  if (!inner) return null;
  return { ...inner, from: Math.max(0, inner.from - 2), to: Math.max(0, inner.to - 2) };
}

/**
 * Reads the word under the caret with the formula tokenizer, as if it were
 * being typed: a name in [ ], a value or function inside a [= formula (and
 * which call input it is, also from inside a nested [name]), or the field's
 * word outside brackets. The whole word counts, also the part after the caret,
 * so a pick replaces all of it.
 *
 * @param text Field text.
 * @param caret Caret index.
 * @param words True when the field takes one of a few words.
 * @param phrase True for a condition or Where field, read as a formula outside
 *   brackets.
 * @param reference True when the field names something without brackets.
 * @returns Context, or null where nothing fits, such as after a number outside
 *   a call.
 */
export function solidScriptSuggestionContext(
  text: string,
  caret: number,
  words: boolean,
  phrase = false,
  reference = false,
): SolidScriptSuggestionContext | null {
  if (reference && text.trim() === '')
    return { kind: 'name', from: 0, to: text.length, prefix: '', offer: true, call: null };
  if (reference && !text.trimStart().startsWith('['))
    return { kind: 'name', from: 0, to: text.length, prefix: text.trim(), offer: true, call: null };
  if (phrase && !solidScriptSuggestionBrackets(text.slice(0, caret)).at(-1))
    return solidScriptSuggestionPhraseContext(text, caret);
  const before = text.slice(0, caret);
  const open = solidScriptSuggestionBrackets(before);
  const top = open.at(-1);
  if (!top)
    return words ? { kind: 'word', from: 0, to: text.length, prefix: text.trim(), offer: true, call: null } : null;
  const rest = /^[A-Za-z0-9_.]*/.exec(text.slice(caret))?.[0] ?? '';
  if (!top.formula) return solidScriptSuggestionNameContext(before, open, caret, rest);
  return solidScriptSuggestionFormulaContext(before.slice(top.start + 2), caret, rest);
}

/**
 * Reads the [name] being typed, and the call of the formula around it.
 *
 * @param before Field text before the caret.
 * @param open Open brackets, innermost last; the innermost is a name.
 * @param caret Caret index.
 * @param rest Rest of the name after the caret.
 * @returns Context, or null when the bracket holds more than a name.
 */
function solidScriptSuggestionNameContext(
  before: string,
  open: readonly { start: number; formula: boolean }[],
  caret: number,
  rest: string,
): SolidScriptSuggestionContext | null {
  const top = open.at(-1)!;
  const prefix = before.slice(top.start + 1) + rest;
  if (prefix !== '' && !SOLID_SCRIPT_SUGGESTION_BRACKET.test(prefix)) return null;
  const outer = open
    .slice(0, -1)
    .reverse()
    .find((entry) => entry.formula);
  const call = outer ? solidScriptSuggestionCallAt(before.slice(outer.start + 2, top.start)) : null;
  return { kind: 'name', from: top.start, to: caret + rest.length, prefix, offer: true, call };
}

/**
 * Reads the value or function being typed in a [= formula, and the call it is
 * in. After a value an operator comes, not another value, so there only the
 * call is explained.
 *
 * @param formula Formula text before the caret.
 * @param caret Caret index.
 * @param rest Rest of the word after the caret.
 * @returns Context, or null when the formula cannot be read or nothing fits.
 */
function solidScriptSuggestionFormulaContext(
  formula: string,
  caret: number,
  rest: string,
): SolidScriptSuggestionContext | null {
  const typed = SOLID_SCRIPT_SUGGESTION_TAIL.exec(formula)?.[0] ?? '';
  const prefix = typed + (typed === '' && !/^[A-Za-z_]/.test(rest) ? '' : rest);
  let tokens: SolidScriptToken[];
  try {
    tokens = new SolidScriptLexer(formula.slice(0, formula.length - typed.length)).tokenize().slice(0, -1);
  } catch {
    return null;
  }
  const call = solidScriptSuggestionCallFind(tokens);
  const last = tokens.at(-1);
  const from = caret - typed.length;
  if (last && (last.kind !== 'symbol' || last.text === ')' || last.text === ']' || last.text === '}'))
    return call ? { kind: 'formula', from: caret, to: caret, prefix: '', offer: false, call } : null;
  return { kind: 'formula', from, to: from + prefix.length, prefix, offer: true, call };
}
