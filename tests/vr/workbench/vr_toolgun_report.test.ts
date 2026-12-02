import { describe, expect, it } from 'vitest';
import { vrSelectionDescribe, vrToolgunAimText, vrToolgunIsAimed } from '@/vr/workbench/vr_toolgun_report.js';
import { vrTestTool } from './vr_workbench_test_tools.js';

describe('toolgun breadcrumbs and point and shoot', () => {
  it('aims the actions that change the selection, not undo, menus or tool modes', () => {
    expect(vrToolgunIsAimed(vrTestTool('Brush', 'Brush: Subtract'))).toBe(true);
    expect(vrToolgunIsAimed(vrTestTool('Quick', 'Delete'))).toBe(true);
    expect(vrToolgunIsAimed(vrTestTool('Colors', 'Red'))).toBe(true);
    expect(vrToolgunIsAimed(vrTestTool('Quick', 'Undo'))).toBe(false);
    expect(vrToolgunIsAimed(vrTestTool('Brush', 'Inverted World'))).toBe(false);
    expect(vrToolgunIsAimed(vrTestTool('Tools', 'Move', 'mode'))).toBe(false);
  });

  it('describes where a shot went and the selection it acted on', () => {
    expect(vrToolgunAimText(3.14, false)).toBe('at 3.1 m');
    expect(vrToolgunAimText(null, false)).toBe('at nothing');
    expect(vrToolgunAimText(0.5, true)).toBe('at the bench');
    expect(vrSelectionDescribe([])).toBe('nothing selected');
    expect(vrSelectionDescribe(['Brush'])).toBe('"Brush"');
    expect(vrSelectionDescribe(['A', 'B', 'C'])).toBe('3 objects ("A", "B", …)');
  });
});
