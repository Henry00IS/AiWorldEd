import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { DebugMenuPresenceTrace } from '@/ui/debug_menu/debug_menu_presence_trace.js';
import { DebugMenuPresence } from '@/ui/debug_menu/debug_menu_presence.js';

afterEach(() => vi.unstubAllGlobals());

describe('DebugMenuPresence', () => {
  it('switches recording with its checkbox and shows the state in the status bar', () => {
    const trace = new DebugMenuPresenceTrace();
    const tab = new DebugMenuPresence(trace);
    tab.show();
    const box = tab.element.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    trace.packet('A', 1, new THREE.Vector3(), 0, 'none');
    expect([trace.isEnabled(), tab.status()]).toEqual([true, 'Recording · 1 lines']);
    trace.setEnabled(false);
    expect(box.checked).toBe(false);
    tab.dispose();
  });

  it('copies the log to the clipboard, and says so when the browser refuses', async () => {
    const trace = new DebugMenuPresenceTrace();
    trace.setEnabled(true);
    trace.packet('A', 1, new THREE.Vector3(), 0, 'hang');
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const tab = new DebugMenuPresence(trace);
    await tab.copy();
    expect(writeText).toHaveBeenCalledWith('rx 1.0 A feet 0.000,0.000,0.000 flags 0 stance hang');
    expect(tab.element.textContent).toContain('Copied 1 lines');
    writeText.mockRejectedValue(new Error('denied'));
    await tab.copy();
    expect(tab.element.textContent).toContain('Copy refused by the browser');
  });
});
