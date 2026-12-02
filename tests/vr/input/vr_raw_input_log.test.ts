import { describe, expect, it } from 'vitest';
import { VrRawInputLog, vrRawInputRoute } from '@/vr/input/vr_raw_input_log.js';

/**
 * Builds a five-button Index gamepad.
 *
 * @returns Gamepad and its buttons and axes.
 */
function vrTestGamepad() {
  const buttons = Array.from({ length: 5 }, () => ({ pressed: false, touched: false, value: 0 }));
  const axes = [0, 0, 0, 0];
  return { gamepad: { buttons, axes } as unknown as Gamepad, buttons, axes };
}

describe('VrRawInputLog', () => {
  it('records only changes past a step, with where each input goes, and only while on', () => {
    let now = 0;
    const log = new VrRawInputLog(() => now);
    const { gamepad, buttons, axes } = vrTestGamepad();
    log.record('right', true, gamepad, false);
    expect(log.read()).toEqual([]);
    log.recordingSet(true);
    log.record('right', true, gamepad, false);
    now = 10;
    Object.assign(buttons[0] ?? {}, { value: 0.05, touched: true });
    axes[0] = 0.1;
    log.record('right', true, gamepad, false);
    now = 20;
    Object.assign(buttons[0] ?? {}, { value: 1, pressed: true });
    log.record('right', true, gamepad, false);
    log.record('right', true, gamepad, true);
    expect(log.read()).toEqual([
      '+0 ms right: 5 buttons, 4 axes',
      '+10 ms right button 0 value 0.05 up touched -> laser click / toolgun fire',
      '+20 ms right button 0 value 1.00 pressed touched -> laser click / toolgun fire',
      '+20 ms right: input blocked (session not focused)',
    ]);
  });

  it('routes the off hand and the axes', () => {
    expect(vrRawInputRoute('button', 0, false)).toBe('grapple');
    expect(vrRawInputRoute('button', 4, false)).toMatch(/^jump/);
    expect(vrRawInputRoute('axis', 1, true)).toBe('touchpad position (no action)');
    expect(vrRawInputRoute('axis', 3, false)).toBe('stick: walk');
  });
});
