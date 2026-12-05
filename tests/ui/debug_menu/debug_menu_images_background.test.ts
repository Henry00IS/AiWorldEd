import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  projectDesktopFileTransportChannelRead,
  projectDesktopFileTransportReset,
  projectDesktopFileTransportRpcRead,
} from '@/project/desktop/project_desktop_file_channel.js';
import { debugMenuImagesBackgroundText } from '@/ui/debug_menu/debug_menu_images.js';

describe('Debug Menu image background line', () => {
  afterEach(() => {
    projectDesktopFileTransportReset();
    vi.restoreAllMocks();
  });

  it('says how desktop files are read, and why it fell back', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    projectDesktopFileTransportReset();
    expect(debugMenuImagesBackgroundText()).toContain('Desktop file reads: no desktop reads yet');
    projectDesktopFileTransportChannelRead();
    expect(debugMenuImagesBackgroundText()).toContain('loopback channel (1 reads, 0 via RPC)');
    projectDesktopFileTransportRpcRead('the desktop app refused to open a file channel');
    projectDesktopFileTransportRpcRead('the desktop app refused to open a file channel');
    expect(debugMenuImagesBackgroundText()).toContain(
      'RPC FALLBACK — the desktop app refused to open a file channel (2 reads via RPC, 1 via the channel)',
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(debugMenuImagesBackgroundText()).toMatch(/^Thumbnail worker: /);
  });
});
