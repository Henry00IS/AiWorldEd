import { describe, expect, it, vi } from 'vitest';
import { vrLabelArrowCorners, vrLabelFit, vrLabelLayout, vrLabelSplit } from '@/vr/ui/vr_label_canvas.js';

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

describe('vrLabelArrowCorners', () => {
  it('points the arrow tip right, down, left and up inside the box', () => {
    const tip = (turns: number): [number, number] => vrLabelArrowCorners(200, 100, turns)[0] ?? [0, 0];
    expect(tip(0)[0]).toBeCloseTo(124);
    expect(tip(0.25)[1]).toBeCloseTo(72);
    expect(tip(0.5)[0]).toBeCloseTo(76);
    expect(tip(0.75)[1]).toBeCloseTo(24);
    for (const [x, y] of vrLabelArrowCorners(200, 100, 0.25)) {
      expect(x).toBeGreaterThan(0);
      expect(y).toBeLessThan(100);
    }
  });
});

describe('vrLabelLayout', () => {
  it('splits a long name onto two lines and remembers the fit', () => {
    const { context, measures } = measuringContext();
    const layout = vrLabelLayout(context, 'Extrude Region Along Normals', 384, 192, 0.44);
    expect(layout.lines).toHaveLength(2);
    expect(layout.heights).toEqual([0.31, 0.67]);
    const count = measures();
    expect(vrLabelLayout(context, 'Extrude Region Along Normals', 384, 192, 0.44)).toBe(layout);
    expect(measures()).toBe(count);
    expect(vrLabelLayout(context, 'Move', 384, 192, 0.44).lines).toEqual(['Move']);
  });
});

describe('VrLabelCanvas picture', () => {
  it('paints a picture left of the text and repaints when the picture arrives', async () => {
    const { VrLabelCanvas } = await import('@/vr/ui/vr_label_canvas.js');
    const calls: { name: string; args: unknown[] }[] = [];
    const context = new Proxy(
      { font: '', fillStyle: '', textAlign: '', textBaseline: '', lineWidth: 0, strokeStyle: '' },
      {
        get(target, key) {
          if (key in target) return target[key as keyof typeof target];
          if (key === 'measureText') return (text: string) => ({ width: text.length * 10 });
          return (...args: unknown[]) => calls.push({ name: String(key), args });
        },
        set(target, key, value) {
          (target as Record<string, unknown>)[String(key)] = value;
          return true;
        },
      },
    );
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    const label = new VrLabelCanvas(400, 100);
    expect(label.draw('Brick')).toBe(true);
    expect(label.draw('Brick')).toBe(false);
    const picture = {} as CanvasImageSource;
    expect(label.draw('Brick', undefined, picture)).toBe(true);
    const drawn = calls.find((call) => call.name === 'drawImage');
    expect(drawn?.args.slice(1)).toEqual([14, 14, 72, 72]);
    const text = calls.filter((call) => call.name === 'fillText').at(-1);
    expect(Number(text?.args[1])).toBeGreaterThan(200);
    spy.mockRestore();
    label.dispose();
  });
});
