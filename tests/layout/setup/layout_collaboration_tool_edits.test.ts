import { describe, expect, it, vi } from 'vitest';
import { Tool } from '@/editor/tools/tool.js';
import { GeneratorTool } from '@/editor/tools/generator/generator_tool.js';
import {
  layoutCollaborationGeneratorCancel,
  layoutCollaborationGeneratorChanging,
  layoutCollaborationToolEdits,
} from '@/layout/setup/layout_collaboration_host.js';
import type { PlayerPlaySession } from '@/player/session/player_play_session.js';
import { PlayerPlayTool } from '@/player/tool/player_play_tool.js';

/** Minimal scene-editing tool. */
class EditTool extends Tool {}

describe('layoutCollaborationToolEdits', () => {
  it('treats a single-use editing tool as a running edit operation', () => {
    const tool = new EditTool();
    expect(layoutCollaborationToolEdits(tool)).toBe(false);
    tool.parent = new EditTool();
    expect(layoutCollaborationToolEdits(tool)).toBe(true);
  });

  // Regression: a viewer's live tick cancels running edit operations every
  // frame, which cancelled play mode (a single-use tool) right after entering.
  it('never treats play mode as an edit operation, so viewers can play', () => {
    const play = new PlayerPlayTool({} as PlayerPlaySession);
    play.parent = new EditTool();
    expect(play.isSingleUse).toBe(true);
    expect(play.changesScene()).toBe(false);
    expect(layoutCollaborationToolEdits(play)).toBe(false);
    expect(layoutCollaborationToolEdits(null)).toBe(false);
  });
});

describe('layoutCollaborationGeneratorChanging', () => {
  it('treats a running Generator tool change as an edit operation and gives it back on request', () => {
    const tool = new GeneratorTool();
    const changing = vi.spyOn(tool, 'changing').mockReturnValue(true);
    const cancel = vi.spyOn(tool, 'cancelChange').mockReturnValue(true);
    expect(layoutCollaborationGeneratorChanging(tool)).toBe(true);
    expect(layoutCollaborationGeneratorCancel(tool)).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
    changing.mockReturnValue(false);
    cancel.mockReturnValue(false);
    expect(layoutCollaborationGeneratorChanging(tool)).toBe(false);
    expect(layoutCollaborationGeneratorCancel(tool)).toBe(false);
  });

  it('ignores other tools and no tool', () => {
    expect(layoutCollaborationGeneratorChanging(new EditTool())).toBe(false);
    expect(layoutCollaborationGeneratorCancel(new EditTool())).toBe(false);
    expect(layoutCollaborationGeneratorChanging(null)).toBe(false);
    expect(layoutCollaborationGeneratorCancel(null)).toBe(false);
  });

  it('is idle for a Generator tool outside the editor', () => {
    const tool = new GeneratorTool();
    expect(layoutCollaborationGeneratorChanging(tool)).toBe(false);
    expect(layoutCollaborationGeneratorCancel(tool)).toBe(false);
  });
});
