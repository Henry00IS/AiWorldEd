import { solidScriptStringEscapes } from './solid_script_lexer.js';

/**
 * Tells whether field text is one text in double quotes, the way Echo prints a
 * text in a list once the outer brackets are dropped, such as "Left".
 *
 * @param text Field text.
 * @returns True when the whole text is one quoted string.
 */
export function solidScriptFieldQuotedValue(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed.startsWith('"')) return false;
  let index = 1;
  while (index < trimmed.length) {
    if (solidScriptStringEscapes(trimmed, index)) {
      index += 2;
      continue;
    }
    if (trimmed[index] === '"') {
      if (index !== trimmed.length - 1) return false;
      return true;
    }
    index += 1;
  }
  throw new Error('text is missing its closing quote');
}
