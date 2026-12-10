import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOLID_SCRIPT_EXAMPLES } from '@/solid_script/examples/solid_script_examples.js';

/**
 * Docs that list the Built-In Modifier examples. Each must name every example
 * of that group in the Examples window, so the AI-facing docs cannot fall
 * behind a newly added example.
 */
const DOCS = [
  'src/ai/shared/mcp_instructions.ts',
  'src/solid_script/reference/solid_script_reference.ts',
  'src/ai/README.md',
  'documentation/solidscript.md',
];

const builtIn = SOLID_SCRIPT_EXAMPLES.filter((example) => example.group === 'Built-In Modifiers').map(
  (example) => example.name,
);

/** Tells whether text names an example as a whole name, not inside a longer one. */
function names(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z])${escaped}([^A-Za-z]|$)`).test(text);
}

describe('Docs listing the Built-In Modifier examples', () => {
  it('find the examples of the Built-In Modifiers group', () => {
    expect(builtIn.length).toBeGreaterThan(0);
  });

  it.each(DOCS)('%s names every Built-In Modifier example', (doc) => {
    const text = readFileSync(doc, 'utf8');
    expect(builtIn.filter((name) => !names(text, name))).toEqual([]);
  });
});
