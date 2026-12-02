import { describe, expect, it } from 'vitest';
import { VrNumpadEntry, vrNumpadClamp, vrNumpadFormat, vrNumpadNudge } from '@/vr/numpad/vr_numpad_field.js';

/**
 * Types keys into a fresh entry.
 *
 * @param keys Keys ("<" is backspace).
 * @returns Entry.
 */
function typed(...keys: string[]): VrNumpadEntry {
  const entry = new VrNumpadEntry();
  keys.forEach((key) => (key === '<' ? entry.backspace() : entry.type(key)));
  return entry;
}

describe('VrNumpadEntry', () => {
  it('shows the field value until the first key replaces it', () => {
    const entry = new VrNumpadEntry();
    expect(entry.display(1.25)).toBe('1.25');
    expect(entry.value()).toBeNull();
    entry.type('3');
    expect(entry.display(1.25)).toBe('3');
    expect(entry.value()).toBe(3);
  });

  it('types decimals, a sign that flips and backspace', () => {
    expect(typed('.', '5').display(0)).toBe('0.5');
    expect(typed('1', '.', '.', '2').value()).toBe(1.2);
    expect(typed('-', '.', '2').value()).toBe(-0.2);
    expect(typed('4', '-').value()).toBe(-4);
    expect(typed('4', '-', '-').value()).toBe(4);
    expect(typed('1', '2', '<').value()).toBe(1);
    expect(typed('<').value()).toBeNull();
    expect(typed('-').value()).toBeNull();
  });

  it('forgets typing on reset', () => {
    const entry = typed('9');
    entry.reset();
    expect(entry.getIsTyped()).toBe(false);
    expect(entry.display(2)).toBe('2');
  });
});

describe('vrNumpad helpers', () => {
  it('formats without float noise or negative zero', () => {
    expect(vrNumpadFormat(0.1 + 0.2)).toBe('0.3');
    expect(vrNumpadFormat(-0)).toBe('0');
    expect(vrNumpadFormat(-12.345678)).toBe('-12.3457');
  });

  it('nudges onto the step grid', () => {
    expect(vrNumpadNudge(1, 0.25, 1)).toBe(1.25);
    expect(vrNumpadNudge(1.1, 0.25, 1)).toBe(1.25);
    expect(vrNumpadNudge(1.1, 0.25, -1)).toBe(1);
    expect(vrNumpadNudge(0, 15, -1)).toBe(-15);
    expect(vrNumpadNudge(0.3, 0.1, 1)).toBe(0.4);
  });

  it('clamps and rounds to the field', () => {
    expect(vrNumpadClamp({ integer: true, min: 1, max: 64 }, 3.6)).toBe(4);
    expect(vrNumpadClamp({ integer: true, min: 1 }, -2)).toBe(1);
    expect(vrNumpadClamp({ max: 2 }, 5)).toBe(2);
    expect(vrNumpadClamp({}, 0.5)).toBe(0.5);
  });
});
