import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayerPlayTool } from '@/player/tool/player_play_tool.js';
import { PLAYER_PLAY_GEAR_KEY_DEFAULT } from '@/player/tool/player_play_gear_key.js';
import type { PlayerPlaySession } from '@/player/session/player_play_session.js';

describe('PlayerPlayTool gear key', () => {
  afterEach(() => vi.restoreAllMocks());

  it('defaults to the physical key left of W', () => {
    expect(PLAYER_PLAY_GEAR_KEY_DEFAULT).toBe('KeyQ');
    const { tool, cycleGear } = createTool();
    tool.onKeyDown('KeyQ', press('KeyQ', 'q'));
    expect(cycleGear).toHaveBeenCalledTimes(1);
  });

  it('matches the key position on AZERTY, where the key left of W prints A', () => {
    const { tool, cycleGear } = createTool();
    tool.onKeyDown('KeyA', press('KeyQ', 'a'));
    expect(cycleGear).toHaveBeenCalledTimes(1);
  });

  it('ignores the key that prints Q on AZERTY, which sits somewhere else', () => {
    const { tool, cycleGear } = createTool();
    tool.onKeyDown('KeyQ', press('KeyA', 'q'));
    expect(cycleGear).not.toHaveBeenCalled();
  });

  it('matches the position on QWERTZ and Dvorak the same way', () => {
    const { tool, cycleGear } = createTool();
    tool.onKeyDown('KeyQ', press('KeyQ', 'q'));
    tool.onKeyDown('KeyQuote', press('KeyQ', "'"));
    expect(cycleGear).toHaveBeenCalledTimes(2);
  });

  it('no longer reacts to the 7 key', () => {
    const { tool, cycleGear } = createTool();
    tool.onKeyDown('Digit7', press('Digit7', '7'));
    expect(cycleGear).not.toHaveBeenCalled();
  });

  it('works while Shift (run) is held and ignores key repeat', () => {
    const { tool, cycleGear } = createTool();
    tool.onKeyDown('KeyQ', press('KeyQ', 'Q', { shiftKey: true }));
    tool.onKeyDown('KeyQ', press('KeyQ', 'q', { repeat: true }));
    expect(cycleGear).toHaveBeenCalledTimes(1);
  });

  it('follows a rebinding at once, without a new tool', () => {
    let code = 'KeyQ';
    const { tool, cycleGear } = createTool(() => code);
    code = 'KeyG';
    tool.onKeyDown('KeyQ', press('KeyQ', 'q'));
    expect(cycleGear).not.toHaveBeenCalled();
    tool.onKeyDown('KeyG', press('KeyG', 'g'));
    expect(cycleGear).toHaveBeenCalledTimes(1);
  });

  it('leaves the key to the placed keyboard, where Q plays a note', () => {
    const { tool, cycleGear } = createTool(undefined, true);
    tool.onKeyDown('KeyQ', press('KeyQ', 'q'));
    expect(cycleGear).not.toHaveBeenCalled();
  });

  it('falls back to the layout key code when no event is given', () => {
    const { tool, cycleGear } = createTool();
    tool.onKeyDown('KeyQ');
    expect(cycleGear).toHaveBeenCalledTimes(1);
  });
});

/**
 * Builds a keydown event.
 *
 * @param code Physical key position.
 * @param key Character the key produces.
 * @param init Extra event fields.
 * @returns Keyboard event.
 */
function press(code: string, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent('keydown', { code, key, ...init });
}

/**
 * Builds a play tool on a session double.
 *
 * @param getGearKeyCode Optional gear key getter.
 * @param keyboardPlaced Whether the keyboard toy stands on the floor.
 * @returns Tool and the gear cycling spy.
 */
function createTool(
  getGearKeyCode?: () => string,
  keyboardPlaced = false,
): { tool: PlayerPlayTool; cycleGear: ReturnType<typeof vi.fn> } {
  const cycleGear = vi.fn();
  const session = {
    cycleGear,
    selectToy: vi.fn(),
    getKeyboard: () => ({ isPlaced: () => keyboardPlaced }),
  } as unknown as PlayerPlaySession;
  return { tool: new PlayerPlayTool(session, getGearKeyCode), cycleGear };
}
