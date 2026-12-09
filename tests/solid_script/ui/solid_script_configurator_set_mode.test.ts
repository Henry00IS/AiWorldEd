import { describe, expect, it } from 'vitest';
import { solidScriptCommandFind } from '@/solid_script/commands/solid_script_command_catalog.js';
import type { SolidScriptCommandParameter } from '@/solid_script/commands/solid_script_command.js';
import { solidScriptConfiguratorFieldBuild } from '@/solid_script/ui/solid_script_configurator_fields.js';

/**
 * Checks a text typed into the Variable field of Set.
 *
 * @param text Typed text.
 * @returns Problem the field shows, or an empty string.
 */
function setVariableProblem(text: string): string {
  const parameter: SolidScriptCommandParameter | undefined = solidScriptCommandFind('variable')?.parameters.find(
    (entry) => entry.key === 'name',
  );
  if (parameter === undefined) throw new Error('Set has no Variable field');
  return solidScriptConfiguratorFieldBuild(parameter, text, () => {}).problem();
}

describe('SolidScript configurator Set Variable field and Mode', () => {
  it('accepts a brush Mode, on one brush or a list of them', () => {
    for (const text of ['Item.Mode', 'Object.Mode', 'Got.Modes', 'Got(0).Mode', 'Objects.Modes(1)'])
      expect(setVariableProblem(text), text).toBe('');
  });

  it('accepts the Mode of the received brushes through $Input.Objects', () => {
    for (const text of ['$Input.Objects.Mode', '$Input.Objects.Modes', '$Input.Objects.Modes(0)'])
      expect(setVariableProblem(text), text).toBe('');
  });

  it('still refuses members and built-in values that can only be read', () => {
    expect(setVariableProblem('Object.Edges')).toMatch(/Object\.Edges can only be read/);
    expect(setVariableProblem('Face.Center')).toMatch(/Face\.Center can only be read/);
    for (const text of ['$Box.Mode', '$Script.Mode', '$Input.Size', '$Box.Width'])
      expect(setVariableProblem(text), text).not.toBe('');
  });
});
