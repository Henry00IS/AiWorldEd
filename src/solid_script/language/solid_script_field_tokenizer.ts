import { solidScriptFieldEscapes, solidScriptFieldPieces } from './solid_script_field.js';
import { solidScriptFormulaListStarts } from './solid_script_formula_list_literal.js';
import { solidScriptStringEscapes } from './solid_script_lexer.js';
import type {
  SolidScriptFieldToken,
  SolidScriptFieldTokenKind,
  SolidScriptFieldTokenStart,
} from './solid_script_field_tokens.js';

/** Words a formula reads as values or operators, not as names. */
const SOLID_SCRIPT_FIELD_KEYWORDS = new Set(['true', 'false', 'undef', 'and', 'or', 'not', 'for']);

/** A name, with dotted parts such as $Local.Width or Pos.X. */
const SOLID_SCRIPT_FIELD_WORD = /^\$?[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)*/;

/** A number in a formula. */
const SOLID_SCRIPT_FIELD_NUMBER = /^(?:\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)/;

/** A whole number or decimal standing alone in plain text. */
const SOLID_SCRIPT_FIELD_PLAIN_NUMBER = /^-?\d+(?:\.\d+)?$/;

/**
 * A run of plain text up to the next bracket, $, space, quote, comma or
 * semicolon: commas and semicolons part list items and points, so each number
 * shows.
 */
const SOLID_SCRIPT_FIELD_PLAIN_WORD = /^[^[$\s',;]+/;

/** How text inside a bracket reads. */
type SolidScriptFieldReadMode = 'text' | 'name' | 'formula';

/** One open bracket while reading. */
interface SolidScriptFieldOpen {
  /** Index of its token. */
  token: number;
  /** Character that closes it. */
  close: string;
  /** How text inside it is read. */
  mode: 'name' | 'formula';
}

/**
 * Names the kind of a word: $Local. and $Persistent. names, built-in values
 * such as Face.Center (with an optional .X part), or a name of the script.
 *
 * @param word Word as written.
 * @returns Kind.
 */
export function solidScriptFieldWordKind(word: string): SolidScriptFieldTokenKind {
  const lower = word.toLowerCase();
  if (lower.startsWith('$local.')) return 'local';
  if (lower.startsWith('$persistent.')) return 'persistent';
  if (lower.startsWith('$')) return 'system';
  return 'name';
}

/**
 * Finds where the lists in brackets a formula of field text reads itself start,
 * such as [1, "a"] in [=Reversed([1, "a"])]; none while the brackets are
 * broken.
 *
 * @param text Field text.
 * @param start How the text outside brackets reads.
 * @returns Places of the [ of each list.
 */
function solidScriptFieldTokensLists(text: string, start: SolidScriptFieldTokenStart): ReadonlySet<number> {
  try {
    return solidScriptFormulaListStarts(solidScriptFieldPieces(text), start === 'formula');
  } catch {
    return new Set();
  }
}

/**
 * Reads field text into tokens one piece at a time. Each step method reads the
 * piece at the current index when it is of its kind and returns true, else
 * leaves the index alone and returns false.
 */
export class SolidScriptFieldTokenizer {
  /** Pieces read so far. */
  readonly tokens: SolidScriptFieldToken[] = [];
  /** Brackets still open, innermost last. */
  private readonly open: SolidScriptFieldOpen[] = [];
  /** Places of the [ of each list a formula reads itself. */
  private readonly lists: ReadonlySet<number>;
  /** Index of the next character to read. */
  private index = 0;

  /**
   * Prepares to read field text.
   *
   * @param text Field text.
   * @param start How the text outside brackets reads.
   */
  constructor(
    private readonly text: string,
    private readonly start: SolidScriptFieldTokenStart,
  ) {
    this.lists = solidScriptFieldTokensLists(text, start);
  }

  /**
   * Reads the whole text.
   *
   * @returns Pieces in order, covering the whole text.
   */
  read(): SolidScriptFieldToken[] {
    while (this.index < this.text.length) this.step();
    return this.tokens;
  }

  /** Reads one piece at the current index. */
  private step(): void {
    const char = this.text[this.index]!;
    const mode: SolidScriptFieldReadMode = this.open.at(-1)?.mode ?? this.start;
    if (this.escapeRead() || this.bracketOpenRead(char) || this.bracketCloseRead(char, mode)) return;
    if (mode === 'text') return this.plainRead(char);
    if (this.innerOpenRead(char, mode) || this.stringRead(char, mode)) return;
    if (this.numberRead(char, mode) || this.wordRead(mode)) return;
    this.push(mode === 'formula' && !/[\s,;]/.test(char) ? 'operator' : 'text', this.index, this.index + 1);
    this.index += 1;
  }

  /**
   * Adds a piece, joining plain text that follows plain text.
   *
   * @param kind Kind.
   * @param from Index of its first character.
   * @param to Index after its last character.
   * @param checked True for a name or call whose existence can be checked.
   * @returns Token index of the piece.
   */
  private push(kind: SolidScriptFieldTokenKind, from: number, to: number, checked = false): number {
    const last = this.tokens.at(-1);
    if (kind === 'text' && last?.kind === 'text' && last.to === from) last.to = to;
    else this.tokens.push({ kind, from, to, pair: -1, checked });
    return this.tokens.length - 1;
  }

  /**
   * Adds a piece of the given length at the current index and moves past it.
   *
   * @param kind Kind.
   * @param length Characters.
   * @param checked True for a name or call whose existence can be checked.
   */
  private take(kind: SolidScriptFieldTokenKind, length: number, checked = false): void {
    this.push(kind, this.index, this.index + length, checked);
    this.index += length;
  }

  /**
   * Reads a $ escape, which keeps the character after it as typed.
   *
   * @returns True when read.
   */
  private escapeRead(): boolean {
    if (!solidScriptFieldEscapes(this.text, this.index)) return false;
    this.take('text', Math.min(this.text.length, this.index + 2) - this.index);
    return true;
  }

  /**
   * Reads a [ or [= bracket.
   *
   * @param char Character at the index.
   * @returns True when read.
   */
  private bracketOpenRead(char: string): boolean {
    if (char !== '[') return false;
    const formula = this.text[this.index + 1] === '=';
    const token = this.push('bracket', this.index, this.index + (formula ? 2 : 1));
    this.open.push({ token, close: ']', mode: formula || this.lists.has(this.index) ? 'formula' : 'name' });
    this.index += formula ? 2 : 1;
    return true;
  }

  /**
   * Reads a closing bracket that matches an open one.
   *
   * @param char Character at the index.
   * @param mode How the text here reads.
   * @returns True when read.
   */
  private bracketCloseRead(char: string, mode: SolidScriptFieldReadMode): boolean {
    if ((char !== ']' && char !== ')' && char !== '}') || mode === 'text') return false;
    const at = this.open.map((entry) => entry.close).lastIndexOf(char);
    if (at < 0 || (char !== ']' && at !== this.open.length - 1)) return false;
    const entry = this.open[at]!;
    this.open.length = at;
    const token = this.push('bracket', this.index, this.index + 1);
    this.tokens[entry.token]!.pair = token;
    this.tokens[token]!.pair = entry.token;
    this.index += 1;
    return true;
  }

  /**
   * Reads a run of plain text outside brackets; a number standing alone shows
   * as a number.
   *
   * @param char Character at the index.
   */
  private plainRead(char: string): void {
    const word = SOLID_SCRIPT_FIELD_PLAIN_WORD.exec(this.text.slice(this.index))?.[0] ?? char;
    this.take(SOLID_SCRIPT_FIELD_PLAIN_NUMBER.test(word) ? 'number' : 'text', word.length);
  }

  /**
   * Reads a ( or { inside a bracket.
   *
   * @param char Character at the index.
   * @param mode How the text here reads.
   * @returns True when read.
   */
  private innerOpenRead(char: string, mode: 'name' | 'formula'): boolean {
    if (char !== '(' && char !== '{') return false;
    this.open.push({ token: this.push('bracket', this.index, this.index + 1), close: char === '(' ? ')' : '}', mode });
    this.index += 1;
    return true;
  }

  /**
   * Reads a "text" in a formula, up to its closing quote or the end.
   *
   * @param char Character at the index.
   * @param mode How the text here reads.
   * @returns True when read.
   */
  private stringRead(char: string, mode: 'name' | 'formula'): boolean {
    if (mode !== 'formula' || char !== '"') return false;
    let end = this.index + 1;
    while (end < this.text.length && this.text[end] !== '"') end += solidScriptStringEscapes(this.text, end) ? 2 : 1;
    this.take('string', Math.min(this.text.length, end + 1) - this.index);
    return true;
  }

  /**
   * Reads a number. In a [name] bracket a minus is part of a number, as in the
   * vector [1, -2, 3].
   *
   * @param char Character at the index.
   * @param mode How the text here reads.
   * @returns True when read.
   */
  private numberRead(char: string, mode: 'name' | 'formula'): boolean {
    const rest = this.text.slice(this.index);
    const sign = mode === 'name' && char === '-' ? '-' : '';
    const unsigned = SOLID_SCRIPT_FIELD_NUMBER.exec(rest.slice(sign.length))?.[0];
    const number = unsigned === undefined ? undefined : sign + unsigned;
    if (!number || /^[A-Za-z_]/.test(rest.slice(number.length))) return false;
    this.take('number', number.length);
    return true;
  }

  /**
   * Reads a name, keyword or function call.
   *
   * @param mode How the text here reads.
   * @returns True when read.
   */
  private wordRead(mode: 'name' | 'formula'): boolean {
    const word = SOLID_SCRIPT_FIELD_WORD.exec(this.text.slice(this.index))?.[0];
    if (!word) return false;
    const after = this.text.slice(this.index + word.length).trimStart();
    if (mode === 'name') this.take(solidScriptFieldWordKind(word), word.length, this.wordWhole(word));
    else if (SOLID_SCRIPT_FIELD_KEYWORDS.has(word.toLowerCase())) this.take('keyword', word.length);
    else if (after.startsWith('(') && !word.includes('.')) this.take('function', word.length, true);
    else {
      const kind = solidScriptFieldWordKind(word);
      this.take(kind, word.length, kind === 'local');
    }
    return true;
  }

  /**
   * Tells whether a word in a [name] bracket is the whole name, as in [Name],
   * [Name(2)] or [Pos.X]; names built from other names are not checked.
   *
   * @param word Word at the index.
   * @returns True when the word is checked.
   */
  private wordWhole(word: string): boolean {
    const previous = this.tokens.at(-1);
    return (
      previous?.kind === 'bracket' &&
      previous.to === this.index &&
      this.text[previous.from] === '[' &&
      /[\]()]/.test(this.text.charAt(this.index + word.length))
    );
  }
}
