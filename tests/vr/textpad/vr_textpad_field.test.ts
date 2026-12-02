import { describe, expect, it } from 'vitest';
import { VR_TEXTPAD_MAX_LENGTH, VrTextEntry, vrTextCommitValue } from '@/vr/textpad/vr_textpad_field.js';
import { VR_TEXTPAD_WIDTH, vrTextpadButtons, vrTextpadKeyLabel } from '@/vr/textpad/vr_textpad_layout.js';

describe('VR text entry', () => {
  it('starts from the field text, types, deletes and clears; Shift capitalizes one letter', () => {
    const entry = new VrTextEntry();
    entry.reset('Brush');
    entry.type('_');
    entry.shiftToggle();
    entry.type('a');
    entry.type('b');
    expect(entry.getText()).toBe('Brush_Ab');
    entry.backspace();
    expect(entry.getText()).toBe('Brush_A');
    entry.clear();
    expect(entry.getText()).toBe('');
  });

  it('stops at the longest name', () => {
    const entry = new VrTextEntry();
    entry.reset('x'.repeat(VR_TEXTPAD_MAX_LENGTH + 5));
    entry.type('y');
    expect(entry.getText()).toHaveLength(VR_TEXTPAD_MAX_LENGTH);
  });

  it('writes the trimmed text, or the original name when left empty, as the desktop rename does', () => {
    expect(vrTextCommitValue('  Door Frame ', 'Brush.1')).toBe('Door Frame');
    expect(vrTextCommitValue('   ', 'Brush.1')).toBe('Brush.1');
  });

  it('lays out a compact QWERTY whose rows fit the plate', () => {
    const buttons = vrTextpadButtons();
    const labels = buttons.map((button) => vrTextpadKeyLabel(button.key, false));
    expect(labels.slice(11, 22).join('')).toBe('qwertyuiop-');
    expect(labels).toEqual(expect.arrayContaining(['⌫', '⇧', 'Clear', 'Cancel', 'Space', 'Enter']));
    expect(vrTextpadKeyLabel({ kind: 'char', char: 'q' }, true)).toBe('Q');
    expect(buttons.every((button) => Math.abs(button.x) + button.width / 2 < VR_TEXTPAD_WIDTH / 2)).toBe(true);
  });
});
