// @vitest-environment node
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PROJECT_DESKTOP_FILE_CHANNEL_PATH_HEADER,
  PROJECT_DESKTOP_FILE_CHANNEL_ROOT_HEADER,
  PROJECT_DESKTOP_FILE_CHANNEL_TOKEN_HEADER,
  projectDesktopFileChannelFetch,
  projectDesktopFileTransportReset,
  projectDesktopFileTransportStatus,
  type ProjectDesktopFileChannel,
} from '@/project/desktop/project_desktop_file_channel.js';
import { ProjectDesktopFileServer } from '@/project/desktop/project_desktop_file_server.js';
import { ProjectDesktopHost } from '@/project/desktop/project_desktop_host.js';
import type { ProjectDesktopBridge } from '@/project/desktop/project_desktop_protocol.js';
import { ProjectFileSystemDesktop } from '@/project/desktop/project_file_system_desktop.js';

/** Contents that are not valid text, so a text transport would damage them. */
const CONTENTS = new Uint8Array([0, 255, 128, 10, 13, 7]);

/** The editor page's origin in the desktop app. */
const ORIGIN = 'views://main_ui';

/** Port the fake server listens on. */
const PORT = 1234;

let base = '';

/**
 * Hands a request to the server as the browser would send it from the editor
 * page: with Host and Origin headers.
 *
 * @param server Server.
 * @param request Request the client built.
 * @param extra Headers to add or replace (null removes).
 * @returns Response.
 */
function deliver(
  server: ProjectDesktopFileServer,
  request: Request,
  extra: Record<string, string | null> = {},
): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.set('host', `127.0.0.1:${PORT}`);
  headers.set('origin', ORIGIN);
  for (const [name, value] of Object.entries(extra)) {
    if (value === null) headers.delete(name);
    else headers.set(name, value);
  }
  return server.respond(new Request(request.url, { method: request.method, headers }));
}

/**
 * Builds a picked project with one image, a secret outside it, a server
 * answering in-process and a file system using it.
 *
 * @returns Parts of the fixture.
 */
async function fixture() {
  const project = join(base, 'game');
  await mkdir(project, { recursive: true });
  await writeFile(join(project, 'a b.png'), CONTENTS);
  await writeFile(join(base, 'secret.txt'), 'secret');
  const host = new ProjectDesktopHost(join(base, 'roots.json'), async () => project);
  const picked = (await host.pick())!;
  const stop = vi.fn();
  const server = new ProjectDesktopFileServer(host, () => ({ port: PORT, stop }));
  const read = vi.fn((params: { root: string; path: string }) => host.read(params));
  const bridge = {
    fileChannelOpen: vi.fn((params: { root: string; origin: string }) => server.open(params)),
    fileChannelClose: vi.fn(async (params: { root: string }) => server.close(params)),
    read,
  } as unknown as ProjectDesktopBridge;
  return {
    host,
    server,
    stop,
    read,
    bridge,
    root: picked.root,
    fileSystem: new ProjectFileSystemDesktop(bridge, picked),
  };
}

/**
 * Builds a request for one file the way the client does, with overrides.
 *
 * @param channel Channel.
 * @param path Path.
 * @param options Overrides.
 * @returns Request.
 */
function fileRequest(
  channel: ProjectDesktopFileChannel,
  path: string,
  options: { url?: string; method?: string; token?: string | null; root?: string } = {},
): Request {
  const headers: Record<string, string> = {
    [PROJECT_DESKTOP_FILE_CHANNEL_ROOT_HEADER]: encodeURIComponent(options.root ?? channel.root),
    [PROJECT_DESKTOP_FILE_CHANNEL_PATH_HEADER]: encodeURIComponent(path),
  };
  const token = options.token === undefined ? channel.token : options.token;
  if (token !== null) headers[PROJECT_DESKTOP_FILE_CHANNEL_TOKEN_HEADER] = token;
  return new Request(options.url ?? channel.url, { method: options.method ?? 'GET', headers });
}

describe('ProjectDesktopFileServer', () => {
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'aiworlded-files-'));
    projectDesktopFileTransportReset();
    vi.stubGlobal('location', { origin: ORIGIN });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await rm(base, { recursive: true, force: true });
  });

  it('gives a project file system its files as bytes, without the RPC', async () => {
    const { server, read, fileSystem } = await fixture();
    vi.stubGlobal('fetch', (request: Request) => deliver(server, request));
    const file = await fileSystem.fileRead('a b.png');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(CONTENTS);
    expect(file.lastModified).toBeGreaterThan(0);
    expect(read).not.toHaveBeenCalled();
    expect(projectDesktopFileTransportStatus()).toMatchObject({ mode: 'channel', channelReads: 1, rpcReads: 0 });
    await expect(fileSystem.fileRead('missing.png')).rejects.toThrow();
    expect(read).not.toHaveBeenCalled();
  });

  it('keeps the token out of the address', async () => {
    const { server, root } = await fixture();
    const channel = (await server.open({ root, origin: ORIGIN }))!;
    expect(channel.url).toBe(`http://127.0.0.1:${PORT}/file`);
    expect(channel.url).not.toContain(channel.token);
    expect(channel.token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('reads through a channel with plain fetch, as a worker would', async () => {
    const { server, root } = await fixture();
    const channel = (await server.open({ root, origin: ORIGIN }))!;
    vi.stubGlobal('location', undefined);
    vi.stubGlobal('fetch', (request: Request) => deliver(server, request));
    const read = await projectDesktopFileChannelFetch(structuredClone(channel), 'a b.png');
    expect(new Uint8Array(await read.blob.arrayBuffer())).toEqual(CONTENTS);
  });

  it('refuses requests without the right token, origin, host or method', async () => {
    const { server, root } = await fixture();
    const channel = (await server.open({ root, origin: ORIGIN }))!;
    const status = async (request: Request, extra: Record<string, string | null> = {}) =>
      (await deliver(server, request, extra)).status;
    expect(await status(fileRequest(channel, 'a b.png'))).toBe(200);
    expect(await status(fileRequest(channel, 'a b.png', { token: null }))).toBe(403);
    expect(await status(fileRequest(channel, 'a b.png', { token: 'f'.repeat(64) }))).toBe(403);
    expect(await status(fileRequest(channel, 'a b.png', { token: channel.token.slice(1) }))).toBe(403);
    expect(
      await status(fileRequest(channel, 'a b.png', { url: `${channel.url}?token=${channel.token}`, token: null })),
    ).toBe(404);
    expect(await status(fileRequest(channel, 'a b.png', { url: `http://127.0.0.1:${PORT}/other` }))).toBe(404);
    const foreign = await deliver(server, fileRequest(channel, 'a b.png'), { origin: 'https://evil.example' });
    expect(foreign.status).toBe(403);
    expect(foreign.headers.get('access-control-allow-origin')).toBeNull();
    expect(await status(fileRequest(channel, 'a b.png'), { origin: null })).toBe(403);
    expect(await status(fileRequest(channel, 'a b.png'), { origin: 'null' })).toBe(403);
    expect(await status(fileRequest(channel, 'a b.png'), { host: `evil.example:${PORT}` })).toBe(421);
    expect(await status(fileRequest(channel, 'a b.png'), { host: `localhost:${PORT}` })).toBe(421);
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH'])
      expect(await status(fileRequest(channel, 'a b.png', { method }))).toBe(405);
  });

  it('answers the editor origin only, never "*"', async () => {
    const { server, root } = await fixture();
    const channel = (await server.open({ root, origin: ORIGIN }))!;
    const response = await deliver(server, fileRequest(channel, 'a b.png'));
    expect(response.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
  });

  it('serves only opened, picked folders and paths that stay inside them', async () => {
    const { server, root } = await fixture();
    const channel = (await server.open({ root, origin: ORIGIN }))!;
    await symlink(join(base, 'secret.txt'), join(root, 'link.png')).catch(() => undefined);
    const status = async (request: Request) => (await deliver(server, request)).status;
    expect(await status(fileRequest(channel, '../secret.txt'))).toBe(404);
    expect(await status(fileRequest(channel, 'link.png'))).toBe(404);
    expect(await status(fileRequest(channel, 'secret.txt', { root: base }))).toBe(403);
    expect(await status(fileRequest(channel, ''))).toBe(404);
    const malformed = fileRequest(channel, 'a b.png');
    expect((await deliver(server, malformed, { [PROJECT_DESKTOP_FILE_CHANNEL_PATH_HEADER]: '%E0%A4%A' })).status).toBe(
      400,
    );
    expect(await server.open({ root: base, origin: ORIGIN })).toBeNull();
    expect(await server.open({ root, origin: '' })).toBeNull();
  });

  it('answers the CORS preflight for the channel headers only', async () => {
    const { server, root } = await fixture();
    const channel = (await server.open({ root, origin: ORIGIN }))!;
    const preflight = (method: string, headers: string, extra: Record<string, string> = {}) =>
      deliver(
        server,
        new Request(channel.url, {
          method: 'OPTIONS',
          headers: { 'access-control-request-method': method, 'access-control-request-headers': headers, ...extra },
        }),
      );
    const ok = await preflight('GET', 'x-aiworlded-token,x-aiworlded-root,x-aiworlded-path', {
      'access-control-request-private-network': 'true',
    });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(ok.headers.get('access-control-allow-methods')).toBe('GET');
    expect(ok.headers.get('access-control-allow-private-network')).toBe('true');
    expect((await preflight('PUT', 'x-aiworlded-token')).status).toBe(403);
    expect((await preflight('GET', 'x-aiworlded-token,authorization')).status).toBe(403);
  });

  it('runs only while a project is open, with a new token each start', async () => {
    const { server, stop, root } = await fixture();
    expect(server.running()).toBe(false);
    const first = (await server.open({ root, origin: ORIGIN }))!;
    expect(server.running()).toBe(true);
    server.close({ root });
    expect(server.running()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    expect((await deliver(server, fileRequest(first, 'a b.png'))).status).toBe(403);
    const second = (await server.open({ root, origin: ORIGIN }))!;
    expect(second.token).not.toBe(first.token);
    expect((await deliver(server, fileRequest(first, 'a b.png'))).status).toBe(403);
    expect((await deliver(server, fileRequest(second, 'a b.png'))).status).toBe(200);
  });

  it('keeps serving while another opening of the folder is still open', async () => {
    const { server, root } = await fixture();
    await server.open({ root, origin: ORIGIN });
    await server.open({ root, origin: ORIGIN });
    server.close({ root });
    expect(server.running()).toBe(true);
    server.close({ root });
    expect(server.running()).toBe(false);
  });

  it('closes the channel when the project folder is disposed', async () => {
    const { server, bridge, fileSystem } = await fixture();
    vi.stubGlobal('fetch', (request: Request) => deliver(server, request));
    await fileSystem.fileRead('a b.png');
    expect(server.running()).toBe(true);
    fileSystem.dispose();
    await vi.waitFor(() => expect(server.running()).toBe(false));
    expect(bridge.fileChannelClose).toHaveBeenCalledTimes(1);
    await fileSystem.fileRead('a b.png');
    expect(server.running()).toBe(true);
  });

  it('opens the channel again when the server restarted with a new token', async () => {
    const { server, root, read, fileSystem } = await fixture();
    vi.stubGlobal('fetch', (request: Request) => deliver(server, request));
    await fileSystem.fileRead('a b.png');
    server.stop();
    await server.open({ root, origin: ORIGIN });
    const file = await fileSystem.fileRead('a b.png');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(CONTENTS);
    expect(read).not.toHaveBeenCalled();
  });

  it('falls back to the RPC when the server cannot be reached, and says why', async () => {
    const { read, fileSystem } = await fixture();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('unreachable')));
    const file = await fileSystem.fileRead('a b.png');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(CONTENTS);
    expect(read).toHaveBeenCalledTimes(1);
    expect(projectDesktopFileTransportStatus()).toMatchObject({ mode: 'rpc', rpcReads: 1 });
    expect(projectDesktopFileTransportStatus().reason).toContain('unreachable');
    expect(console.warn).toHaveBeenCalled();
  });

  it('falls back to the RPC when the desktop app refuses a channel', async () => {
    const { host, root, read } = await fixture();
    const bridge = {
      fileChannelOpen: async () => null,
      fileChannelClose: async () => undefined,
      read,
    } as unknown as ProjectDesktopBridge;
    const fileSystem = new ProjectFileSystemDesktop(bridge, { root, name: 'game' });
    expect(new Uint8Array(await (await fileSystem.fileRead('a b.png')).arrayBuffer())).toEqual(CONTENTS);
    expect(read).toHaveBeenCalledTimes(1);
    expect(host).toBeDefined();
  });
});
