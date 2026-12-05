/**
 * The desktop app's file-read channel: the Bun process serves the open
 * project's files as plain bytes over a loopback HTTP server, so reading a file
 * never runs base64 or RPC decoding on the editor's main thread. Everything
 * here is plain fetch with no window or DOM, so workers can read project files
 * directly with a {@link ProjectDesktopFileChannel} posted to them.
 *
 * The server only answers requests that carry the per-launch token in a header,
 * come from the editor's own origin, name 127.0.0.1:<port> as Host, use GET,
 * and name a project folder the editor opened (see
 * project_desktop_file_server.ts).
 */

/** Request header carrying the channel's secret token. */
export const PROJECT_DESKTOP_FILE_CHANNEL_TOKEN_HEADER = 'X-AiWorldEd-Token';

/** Request header naming the project folder (URI-encoded). */
export const PROJECT_DESKTOP_FILE_CHANNEL_ROOT_HEADER = 'X-AiWorldEd-Root';

/** Request header naming the project-relative path (URI-encoded). */
export const PROJECT_DESKTOP_FILE_CHANNEL_PATH_HEADER = 'X-AiWorldEd-Path';

/** Response header carrying a served file's modification time. */
export const PROJECT_DESKTOP_FILE_TIME_HEADER = 'X-File-Time';

/**
 * Path of the one address files are read from (fixed, so one CORS preflight is
 * cached for all reads).
 */
export const PROJECT_DESKTOP_FILE_CHANNEL_PATH = '/file';

/**
 * Where and how to read one open project folder's files; structured-cloneable,
 * so it can be posted to a worker.
 */
export interface ProjectDesktopFileChannel {
  /** Loopback address, http://127.0.0.1:<port>/file. */
  url: string;
  /**
   * Secret token of this launch's server; sent in a header, never in the
   * address.
   */
  token: string;
  /** Project folder the channel was opened for. */
  root: string;
}

/** A file read through the channel. */
export interface ProjectDesktopFileChannelRead {
  blob: Blob;
  lastModified: number;
}

/**
 * Why a channel read failed: the channel itself (fall back) or the file
 * (report).
 */
export class ProjectDesktopFileChannelError extends Error {
  /**
   * Creates the error.
   *
   * @param message Text.
   * @param kind "channel" when the channel is unusable, "refused" when the
   *   token was refused (reopen), "file" when the file cannot be read.
   * @param status HTTP status, when there was a response.
   */
  constructor(
    message: string,
    readonly kind: 'channel' | 'refused' | 'file',
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'ProjectDesktopFileChannelError';
  }
}

/**
 * Builds the request that reads one file through a channel (for code that wants
 * to call fetch itself, such as a worker streaming the body).
 *
 * @param channel Channel.
 * @param path Project-relative path.
 * @returns Request.
 */
export function projectDesktopFileChannelRequest(channel: ProjectDesktopFileChannel, path: string): Request {
  return new Request(channel.url, {
    method: 'GET',
    // Not cache: 'no-store': Chromium then skips its CORS preflight cache and
    // sends a preflight before every read. The server's "Cache-Control:
    // no-store" already keeps file bytes out of the HTTP cache.
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: {
      [PROJECT_DESKTOP_FILE_CHANNEL_TOKEN_HEADER]: channel.token,
      [PROJECT_DESKTOP_FILE_CHANNEL_ROOT_HEADER]: encodeURIComponent(channel.root),
      [PROJECT_DESKTOP_FILE_CHANNEL_PATH_HEADER]: encodeURIComponent(path),
    },
  });
}

/**
 * Reads one file through a channel; works on the main thread and in workers.
 *
 * @param channel Channel.
 * @param path Project-relative path.
 * @param signal Cancels the read.
 * @returns Contents and modification time.
 * @throws {ProjectDesktopFileChannelError} Channel when the server cannot be
 *   reached, "refused" when it refused the token or origin, "file" when the
 *   file is missing, outside the folder or too large.
 */
export async function projectDesktopFileChannelFetch(
  channel: ProjectDesktopFileChannel,
  path: string,
  signal?: AbortSignal,
): Promise<ProjectDesktopFileChannelRead> {
  let response: Response;
  try {
    response = await fetch(projectDesktopFileChannelRequest(channel, path), signal ? { signal } : undefined);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ProjectDesktopFileChannelError(`File channel unreachable: ${String(error)}`, 'channel');
  }
  if (response.status === 403 || response.status === 421)
    throw new ProjectDesktopFileChannelError(
      `File channel refused the request (${response.status})`,
      'refused',
      response.status,
    );
  if (!response.ok)
    throw new ProjectDesktopFileChannelError(`Cannot read ${path} (${response.status})`, 'file', response.status);
  return {
    blob: await response.blob(),
    lastModified: Number(response.headers.get(PROJECT_DESKTOP_FILE_TIME_HEADER)) || 0,
  };
}

/** What the desktop file reads currently go through, for the Debug Menu. */
export interface ProjectDesktopFileTransportStatus {
  /**
   * "idle" before the first read, "channel" while the loopback channel works,
   * "rpc" after falling back.
   */
  mode: 'idle' | 'channel' | 'rpc';
  /** Why reads fell back to the RPC, or null. */
  reason: string | null;
  /** Reads served by the channel. */
  channelReads: number;
  /** Reads that went through the RPC (base64 on the main thread). */
  rpcReads: number;
}

const projectDesktopFileTransport: ProjectDesktopFileTransportStatus = {
  mode: 'idle',
  reason: null,
  channelReads: 0,
  rpcReads: 0,
};

/**
 * Returns what desktop file reads go through.
 *
 * @returns A copy of the status.
 */
export function projectDesktopFileTransportStatus(): ProjectDesktopFileTransportStatus {
  return { ...projectDesktopFileTransport };
}

/** Counts one read through the channel. */
export function projectDesktopFileTransportChannelRead(): void {
  projectDesktopFileTransport.mode = 'channel';
  projectDesktopFileTransport.reason = null;
  projectDesktopFileTransport.channelReads += 1;
}

/**
 * Counts one read through the RPC, logging the reason the first time it
 * changes.
 *
 * @param reason Why the channel was not used.
 */
export function projectDesktopFileTransportRpcRead(reason: string): void {
  if (projectDesktopFileTransport.reason !== reason)
    console.warn(`Desktop file reads use the RPC fallback (slower, decoded on the main thread): ${reason}`);
  projectDesktopFileTransport.mode = 'rpc';
  projectDesktopFileTransport.reason = reason;
  projectDesktopFileTransport.rpcReads += 1;
}

/** Resets the status (tests). */
export function projectDesktopFileTransportReset(): void {
  Object.assign(projectDesktopFileTransport, { mode: 'idle', reason: null, channelReads: 0, rpcReads: 0 });
}
