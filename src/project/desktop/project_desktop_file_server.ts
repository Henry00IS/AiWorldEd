import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  PROJECT_DESKTOP_FILE_CHANNEL_PATH,
  PROJECT_DESKTOP_FILE_CHANNEL_PATH_HEADER,
  PROJECT_DESKTOP_FILE_CHANNEL_ROOT_HEADER,
  PROJECT_DESKTOP_FILE_CHANNEL_TOKEN_HEADER,
  PROJECT_DESKTOP_FILE_TIME_HEADER,
  type ProjectDesktopFileChannel,
} from './project_desktop_file_channel.js';
import type { ProjectDesktopHost } from './project_desktop_host.js';
import type { ProjectDesktopFileChannelOpenParams } from './project_desktop_protocol.js';

/** A running loopback HTTP server. */
export interface ProjectDesktopFileServeHandle {
  /** Port it listens on (127.0.0.1 only). */
  port: number;
  /** Stops it, closing open connections. */
  stop(): void;
}

/** Starts a loopback HTTP server (tests replace it). */
export type ProjectDesktopFileServe = (
  respond: (request: Request) => Promise<Response>,
) => ProjectDesktopFileServeHandle;

/** Seconds a browser may cache the CORS preflight of the one file address. */
const PROJECT_DESKTOP_FILE_SERVER_PREFLIGHT_SECONDS = 600;

/** Request headers the editor sends (lower case, as CORS lists them). */
const PROJECT_DESKTOP_FILE_SERVER_HEADERS = [
  PROJECT_DESKTOP_FILE_CHANNEL_TOKEN_HEADER,
  PROJECT_DESKTOP_FILE_CHANNEL_ROOT_HEADER,
  PROJECT_DESKTOP_FILE_CHANNEL_PATH_HEADER,
].map((name) => name.toLowerCase());

/**
 * Serves the open project's files to the editor window (and its workers) as
 * plain bytes over loopback HTTP, the desktop app's file-read channel. The
 * Electrobun RPC carries text only, and decoding every file it moves (base64,
 * AES-GCM, JSON) ran on the window's main thread.
 *
 * Electrobun 2.0.6 offers no way to serve arbitrary folders through its own
 * views:// scheme, so this is a hardened loopback server instead:
 *
 * - It listens on 127.0.0.1 only, on a random port, and only while a project is
 *   open; each start makes a new 256-bit token, dropped when it stops;
 * - Every request must carry the token in a header (never in the address, so it
 *   does not end up in logs or histories); comparison is constant-time;
 * - The Host header must be 127.0.0.1:<port> (blocks DNS rebinding), and the
 *   Origin header must be the editor page's own origin, reported over the
 *   authenticated RPC when the channel opens; CORS is answered for that origin
 *   only, never "*";
 * - Only GET (and the CORS preflight) is answered: the channel cannot write,
 *   rename or delete;
 * - Only folders the editor opened through the channel are served, and the host
 *   still checks that the folder was picked by the user, that the path stays
 *   inside it after resolving symlinks, and the size limit.
 */
export class ProjectDesktopFileServer {
  private token: string | null = null;
  private server: ProjectDesktopFileServeHandle | null = null;
  private readonly roots = new Map<string, number>();
  private readonly origins = new Set<string>();

  /**
   * Creates the server; it starts when a project folder opens a channel.
   *
   * @param host Checks paths and reads the files.
   * @param serve Starts the HTTP server.
   */
  constructor(
    private readonly host: ProjectDesktopHost,
    private readonly serve: ProjectDesktopFileServe = projectDesktopFileServe,
  ) {}

  /**
   * Opens the channel for a project folder the user picked, starting the server
   * with a fresh token when none runs.
   *
   * @param params Folder and the editor page's origin.
   * @returns Channel, or null when the folder was not picked or no server could
   *   be started.
   */
  async open(params: ProjectDesktopFileChannelOpenParams): Promise<ProjectDesktopFileChannel | null> {
    if (typeof params?.root !== 'string' || typeof params.origin !== 'string' || params.origin === '') return null;
    try {
      await this.host.rootAccepted(params.root);
    } catch {
      return null;
    }
    if (this.server === null) {
      try {
        this.token = randomBytes(32).toString('hex');
        this.server = this.serve((request) => this.respond(request));
      } catch {
        this.token = null;
        this.server = null;
        return null;
      }
    }
    this.roots.set(params.root, (this.roots.get(params.root) ?? 0) + 1);
    this.origins.add(params.origin);
    return {
      url: `http://127.0.0.1:${this.server.port}${PROJECT_DESKTOP_FILE_CHANNEL_PATH}`,
      token: this.token!,
      root: params.root,
    };
  }

  /**
   * Closes one opening of a folder's channel; the server stops (and its token
   * is forgotten) when no folder is open any more.
   *
   * @param params Folder.
   */
  close(params: { root: string }): void {
    const count = this.roots.get(params?.root) ?? 0;
    if (count <= 1) this.roots.delete(params?.root);
    else this.roots.set(params.root, count - 1);
    if (this.roots.size > 0) return;
    this.stop();
  }

  /** Stops the server and forgets its token and origins. */
  stop(): void {
    this.server?.stop();
    this.server = null;
    this.token = null;
    this.roots.clear();
    this.origins.clear();
  }

  /**
   * Tells whether the server runs.
   *
   * @returns True while a channel is open.
   */
  running(): boolean {
    return this.server !== null;
  }

  /**
   * Answers one request.
   *
   * @param request Request.
   * @returns Response.
   */
  async respond(request: Request): Promise<Response> {
    const server = this.server;
    const token = this.token;
    if (server === null || token === null) return projectDesktopFileServerRefuse(403);
    const url = new URL(request.url);
    if (request.headers.get('host') !== `127.0.0.1:${server.port}`) return projectDesktopFileServerRefuse(421);
    const origin = request.headers.get('origin');
    if (origin === null || !this.origins.has(origin)) return projectDesktopFileServerRefuse(403);
    if (url.pathname !== PROJECT_DESKTOP_FILE_CHANNEL_PATH || url.search !== '')
      return projectDesktopFileServerRefuse(404, origin);
    if (request.method === 'OPTIONS') return this.preflight(request, origin);
    if (request.method !== 'GET') return projectDesktopFileServerRefuse(405, origin);
    if (!projectDesktopFileServerTokenMatches(request.headers.get(PROJECT_DESKTOP_FILE_CHANNEL_TOKEN_HEADER), token))
      return projectDesktopFileServerRefuse(403, origin);
    let root: string;
    let path: string;
    try {
      root = decodeURIComponent(request.headers.get(PROJECT_DESKTOP_FILE_CHANNEL_ROOT_HEADER) ?? '');
      path = decodeURIComponent(request.headers.get(PROJECT_DESKTOP_FILE_CHANNEL_PATH_HEADER) ?? '');
    } catch {
      return projectDesktopFileServerRefuse(400, origin);
    }
    if (!this.roots.has(root)) return projectDesktopFileServerRefuse(403, origin);
    try {
      const { bytes, lastModified } = await this.host.readBytes({ root, path });
      return new Response(bytes, {
        status: 200,
        headers: {
          ...projectDesktopFileServerHeaders(origin),
          'Content-Type': 'application/octet-stream',
          'Access-Control-Expose-Headers': PROJECT_DESKTOP_FILE_TIME_HEADER,
          [PROJECT_DESKTOP_FILE_TIME_HEADER]: String(lastModified),
        },
      });
    } catch {
      return projectDesktopFileServerRefuse(404, origin);
    }
  }

  /**
   * Answers the CORS preflight of the editor's GET with the channel headers.
   *
   * @param request Preflight.
   * @param origin Its (accepted) origin.
   * @returns Response.
   */
  private preflight(request: Request, origin: string): Response {
    const method = request.headers.get('access-control-request-method');
    const asked = (request.headers.get('access-control-request-headers') ?? '')
      .split(',')
      .map((name) => name.trim().toLowerCase())
      .filter((name) => name !== '');
    if (method !== 'GET' || asked.some((name) => !PROJECT_DESKTOP_FILE_SERVER_HEADERS.includes(name)))
      return projectDesktopFileServerRefuse(403, origin);
    const headers: Record<string, string> = {
      ...projectDesktopFileServerHeaders(origin),
      'Access-Control-Allow-Methods': 'GET',
      'Access-Control-Allow-Headers': PROJECT_DESKTOP_FILE_SERVER_HEADERS.join(', '),
      'Access-Control-Max-Age': String(PROJECT_DESKTOP_FILE_SERVER_PREFLIGHT_SECONDS),
    };
    // Private/Local Network Access preflights from the app's page to loopback.
    if (request.headers.get('access-control-request-private-network') === 'true')
      headers['Access-Control-Allow-Private-Network'] = 'true';
    return new Response(null, { status: 204, headers });
  }
}

/**
 * Headers of every answer to the accepted origin.
 *
 * @param origin Accepted origin.
 * @returns Headers.
 */
function projectDesktopFileServerHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
  };
}

/**
 * A refusal without a body; CORS headers only for the accepted origin, so other
 * pages cannot even read the status.
 *
 * @param status HTTP status.
 * @param origin Accepted origin, or none.
 * @returns Response.
 */
function projectDesktopFileServerRefuse(status: number, origin?: string): Response {
  return new Response(null, {
    status,
    headers: origin === undefined ? { 'Cache-Control': 'no-store' } : projectDesktopFileServerHeaders(origin),
  });
}

/**
 * Compares a presented token with the server's in constant time.
 *
 * @param presented Header value.
 * @param token Server token.
 * @returns True when they match.
 */
function projectDesktopFileServerTokenMatches(presented: string | null, token: string): boolean {
  if (presented === null) return false;
  const a = new TextEncoder().encode(presented);
  const b = new TextEncoder().encode(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Starts a Bun HTTP server on a free loopback port.
 *
 * @param respond Answers requests.
 * @returns Port and stop.
 */
function projectDesktopFileServe(respond: (request: Request) => Promise<Response>): ProjectDesktopFileServeHandle {
  const { Bun: bun } = globalThis as unknown as {
    Bun: { serve: (options: object) => { port: number; stop: (closeActive?: boolean) => void } };
  };
  const server = bun.serve({ hostname: '127.0.0.1', port: 0, maxRequestBodySize: 1024, fetch: respond });
  return { port: server.port, stop: () => server.stop(true) };
}
