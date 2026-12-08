import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { DEBUG_MENU_PRESENCE_TRACE_LINES, DebugMenuPresenceTrace } from '@/ui/debug_menu/debug_menu_presence_trace.js';

describe('DebugMenuPresenceTrace', () => {
  it('records nothing until switched on, then starts a fresh log', () => {
    const trace = new DebugMenuPresenceTrace();
    trace.packet('A', 1, new THREE.Vector3(), 0, 'none');
    expect(trace.count()).toBe(0);
    trace.setEnabled(true);
    trace.packet('A', 2, new THREE.Vector3(1, 2, 3), 1, 'hang');
    trace.setEnabled(false);
    trace.setEnabled(true);
    expect(trace.count()).toBe(0);
  });

  it('marks a frame whose drawn body moved over 10 cm', () => {
    const trace = new DebugMenuPresenceTrace();
    trace.setEnabled(true);
    trace.frame('A', 16, new THREE.Vector3(), 0.05, 'stance hang');
    trace.frame('A', 33, new THREE.Vector3(0, 0, 0.22), 0.22, 'stance hang');
    expect(trace.text().split('\n')).toEqual([
      'fr 16.0 A body 0.000,0.000,0.000 step 0.050 stance hang',
      'fr 33.0 A body 0.000,0.000,0.220 step 0.220 stance hang JUMP',
    ]);
  });

  it('keeps the newest lines only and tells listeners about switches and clears', () => {
    const trace = new DebugMenuPresenceTrace();
    const listener = vi.fn();
    const unsubscribe = trace.subscribe(listener);
    trace.setEnabled(true);
    for (let index = 0; index < DEBUG_MENU_PRESENCE_TRACE_LINES + 5; index++)
      trace.packet('A', index, new THREE.Vector3(), 0, 'none');
    expect(trace.count()).toBe(DEBUG_MENU_PRESENCE_TRACE_LINES);
    expect(trace.text().startsWith('rx 5.0 ')).toBe(true);
    trace.clear();
    unsubscribe();
    trace.setEnabled(false);
    expect([trace.count(), listener.mock.calls.length]).toEqual([0, 2]);
  });
});
