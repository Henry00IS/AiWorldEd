import { describe, expect, it } from 'vitest';
import { vrLabelFit, vrLabelSplit } from '@/vr/ui/vr_label_canvas.js';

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

/**
 * Builds a canvas context whose text is half as wide per character as the font
 * is tall, counting the measures.
 *
 * @returns Context and the measure count.
 */
function measuringContext(): { context: CanvasRenderingContext2D; measures: () => number } {
  let count = 0;
  const context = {
    font: '',
    measureText(text: string) {
      count += 1;
      const size = Number(/(\d+)px/.exec(this.font)?.[1] ?? 0);
      return { width: text.length * size * 0.5 };
    },
  };
  return { context: context as unknown as CanvasRenderingContext2D, measures: () => count };
}

describe('vrLabelFit', () => {
  it('scales straight to the largest fitting size with a handful of measures', () => {
    const { context, measures } = measuringContext();
    const size = vrLabelFit(context, ['Brushes: Transform', 'Array Volume'], 56, 300);
    expect(size).toBe(33);
    expect(18 * size * 0.5).toBeLessThanOrEqual(300);
    expect(18 * (size + 1) * 0.5).toBeGreaterThan(300);
    expect(measures()).toBeLessThanOrEqual(6);
  });

  it('keeps the start size when the text fits, and never goes below the minimum', () => {
    expect(vrLabelFit(measuringContext().context, ['Undo'], 56, 300)).toBe(56);
    expect(vrLabelFit(measuringContext().context, ['x'.repeat(500)], 56, 300)).toBe(10);
  });
});
