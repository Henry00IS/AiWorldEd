// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectDesktopFileServer } from '@/project/desktop/project_desktop_file_server.js';
import { ProjectDesktopHost } from '@/project/desktop/project_desktop_host.js';
import type { ProjectDesktopBridge } from '@/project/desktop/project_desktop_protocol.js';
import { ProjectFileSystemDesktop } from '@/project/desktop/project_file_system_desktop.js';

/** Contents that are not valid text, so a text transport would damage them. */
const CONTENTS = new Uint8Array([0, 255, 128, 10, 13, 7]);

let base = '';

/**
 * Builds a picked project with one image and a server answering in-process.
 *
 * @returns Server, its address, the project root and the file system.
 */
async function serverCreate() {
  const project = join(base, 'game');
  await mkdir(project, { recursive: true });
  await writeFile(join(project, 'a b.png'), CONTENTS);
  await writeFile(join(base, 'secret.txt'), 'secret');
  const host = new ProjectDesktopHost(join(base, 'roots.json'), async () => project);
  const picked = (await host.pick())!;
  const server = new ProjectDesktopFileServer(host, () => 1234);
  const read = vi.fn((params: { root: string; path: string }) => host.read(params));
  const bridge = { fileServer: async () => server.url(), read } as unknown as ProjectDesktopBridge;
  return {
    server,
    url: server.url()!,
    root: picked.root,
    read,
    fileSystem: new ProjectFileSystemDesktop(bridge, picked),
  };
}

describe('ProjectDesktopFileServer', () => {
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'aiworlded-files-'));
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(base, { recursive: true, force: true });
  });

  it('gives a project file system its files as bytes, without the RPC', async () => {
    const { server, read, fileSystem } = await serverCreate();
    vi.stubGlobal('fetch', (url: string) => server.respond(new Request(url)));
    const file = await fileSystem.fileRead('a b.png');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(CONTENTS);
    expect(file.lastModified).toBeGreaterThan(0);
    expect(read).not.toHaveBeenCalled();
    await expect(fileSystem.fileRead('missing.png')).rejects.toThrow();
  });

  it('refuses requests without the token and paths outside picked folders', async () => {
    const { server, url, root } = await serverCreate();
    const status = async (address: string) => (await server.respond(new Request(address))).status;
    const query = (folder: string, path: string) => `?${new URLSearchParams({ root: folder, path })}`;
    expect(await status(url + query(root, 'a b.png'))).toBe(200);
    expect(await status(`http://127.0.0.1:1234/guess${query(root, 'a b.png')}`)).toBe(403);
    expect(await status(url + query(root, '../secret.txt'))).toBe(404);
    expect(await status(url + query(base, 'secret.txt'))).toBe(404);
  });

  it('falls back to the RPC when the server cannot be reached', async () => {
    const { read, fileSystem } = await serverCreate();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('unreachable')));
    const file = await fileSystem.fileRead('a b.png');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(CONTENTS);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
