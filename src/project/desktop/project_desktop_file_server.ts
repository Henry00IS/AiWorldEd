import { randomBytes } from 'node:crypto';
import type { ProjectDesktopHost } from './project_desktop_host.js';
import { PROJECT_DESKTOP_FILE_TIME_HEADER } from './project_desktop_protocol.js';

/** Starts a loopback HTTP server and returns its port (tests replace it). */
export type ProjectDesktopFileServe = (respond: (request: Request) => Promise<Response>) => number;

/**
 * Serves project files to the editor window as plain bytes. The desktop RPC
 * carries text only, and the copies it makes of every file it moves filled the
 * window's memory. Only reachable from this machine, and only with the random
 * token in the address; the host checks every path as it does for the RPC.
 */
export class ProjectDesktopFileServer {
  private readonly token = randomBytes(32).toString('hex');
  private address: string | null = null;

  /**
   * Creates the server; it starts on first use.
   *
   * @param host Reads the files.
   * @param serve Starts the HTTP server.
   */
  constructor(
    private readonly host: ProjectDesktopHost,
    private readonly serve: ProjectDesktopFileServe = projectDesktopFileServe,
  ) {}

  /**
   * Returns the address files are read from, starting the server when needed.
   *
   * @returns Address, or null when no server could be started.
   */
  url(): string | null {
    try {
      this.address ??= `http://127.0.0.1:${this.serve((request) => this.respond(request))}/${this.token}`;
    } catch {
      return null;
    }
    return this.address;
  }

  /**
   * Answers one request.
   *
   * @param request Request naming the project folder and the file.
   * @returns The file's bytes, or an error.
   */
  async respond(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.pathname !== `/${this.token}`) return new Response(null, { status: 403 });
    const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
    const root = url.searchParams.get('root') ?? '';
    const path = url.searchParams.get('path') ?? '';
    try {
      const { bytes, lastModified } = await this.host.readBytes({ root, path });
      const exposed = { 'Access-Control-Expose-Headers': PROJECT_DESKTOP_FILE_TIME_HEADER };
      return new Response(bytes, {
        headers: { ...headers, ...exposed, [PROJECT_DESKTOP_FILE_TIME_HEADER]: String(lastModified) },
      });
    } catch {
      return new Response(null, { status: 404, headers });
    }
  }
}

/**
 * Starts a Bun HTTP server on a free loopback port.
 *
 * @param respond Answers requests.
 * @returns Port.
 */
function projectDesktopFileServe(respond: (request: Request) => Promise<Response>): number {
  const { Bun: bun } = globalThis as unknown as {
    Bun: { serve: (options: object) => { port: number } };
  };
  return bun.serve({ hostname: '127.0.0.1', port: 0, fetch: respond }).port;
}
