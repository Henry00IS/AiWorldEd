import { describe, expect, it } from 'vitest';
import { vrLabelSplit } from '@/vr/ui/vr_label_canvas.js';

describe('vrLabelSplit', () => {
  it('breaks a long key name at the space nearest its middle', () => {
    expect(vrLabelSplit('Edit Mode Select')).toEqual(['Edit Mode', 'Select']);
    expect(vrLabelSplit('Paste (Ctrl+V)')).toEqual(['Paste', '(Ctrl+V)']);
    expect(vrLabelSplit('Box Select')).toEqual(['Box', 'Select']);
    expect(vrLabelSplit('Move')).toBeNull();
    expect(vrLabelSplit('Toolgun: Comfort Vignette   ·   Comfort · Page 1 / 1')).toEqual([
      'Toolgun: Comfort Vignette',
      'Comfort · Page 1 / 1',
    ]);
  });
});
