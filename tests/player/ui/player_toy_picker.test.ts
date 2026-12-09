import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayerToyPicker, playerToyPickerStep } from '@/player/ui/player_toy_picker.js';

describe('PlayerToyPicker', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('steps through empty hands, tennis ball, soccer ball, paper plane, keyboard and grapple, wrapping both ways', () => {
    expect(playerToyPickerStep(null, 100)).toBe('tennis');
    expect(playerToyPickerStep('tennis', 100)).toBe('soccer');
    expect(playerToyPickerStep('soccer', 3)).toBe('plane');
    expect(playerToyPickerStep('plane', 100)).toBe('keyboard');
    expect(playerToyPickerStep('keyboard', 100)).toBe('grapple');
    expect(playerToyPickerStep('grapple', 100)).toBeNull();
    expect(playerToyPickerStep(null, -100)).toBe('grapple');
    expect(playerToyPickerStep('tennis', -1)).toBeNull();
  });

  it('shows one slot per toy over the viewport, highlights and names the selected one, then dims', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const picker = new PlayerToyPicker(document, 'tennis');
    picker.mount(container);
    const element = picker.getElement();
    expect(element.parentElement).toBe(container);
    expect(container.style.position).toBe('relative');
    expect(element.style.pointerEvents).toBe('none');
    const slots = [...element.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(slots.map((slot) => slot.dataset['toy'])).toEqual([
      'empty',
      'tennis',
      'soccer',
      'plane',
      'keyboard',
      'grapple',
    ]);
    expect(slots.map((slot) => slot.textContent)).toEqual(['1', '2', '3', '4', '5', '6']);
    picker.select(null);
    expect(element.textContent).toContain('Empty hands');
    picker.select('plane');
    expect(slots.map((slot) => slot.getAttribute('aria-selected'))).toEqual([
      'false',
      'false',
      'false',
      'true',
      'false',
      'false',
    ]);
    expect(element.textContent).toContain('Paper plane');
    picker.select('keyboard');
    expect(element.textContent).toContain('Keyboard');
    picker.select('grapple');
    expect(element.textContent).toContain('Grapple beam');
    expect(element.style.opacity).toBe('1');
    vi.advanceTimersByTime(2000);
    expect(Number(element.style.opacity)).toBeLessThan(1);
    picker.unmount();
    expect(element.parentElement).toBeNull();
  });

  it('shows the label of the rebound gear key', () => {
    const picker = new PlayerToyPicker(document, null, 'none', 'A');
    expect(picker.getElement().querySelector('.player-toy-picker-gear')?.textContent).toBe('A');
  });

  it('shows the worn gear in its own slot (key Q) with the next gear in an item block raised above it', () => {
    const picker = new PlayerToyPicker(document, null);
    const gear = picker.getElement().querySelector<HTMLElement>('.player-toy-picker-gear');
    const block = () => gear?.querySelector<HTMLElement>('.player-toy-picker-gear-block');
    expect(gear?.dataset['gear']).toBe('none');
    expect(gear?.textContent).toBe('Q');
    expect(block()?.dataset['next']).toBe('boots');
    expect(block()?.title).toBe('Next: Gravity Boots');
    picker.setGear('boots');
    expect(block()?.dataset['next']).toBe('climb');
    expect(block()?.innerHTML).not.toBe(gear?.querySelector('svg')?.outerHTML);
    picker.setGear('climb');
    expect(gear?.dataset['gear']).toBe('climb');
    expect(gear?.title).toBe('Wall Climbing Kit');
    expect(picker.getElement().textContent).toContain('Wall Climbing Kit');
    expect(block()?.dataset['next']).toBe('none');
    expect(picker.getElement().querySelectorAll('[role="option"]')).toHaveLength(6);
  });
});
