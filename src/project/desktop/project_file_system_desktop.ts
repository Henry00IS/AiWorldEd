import type { SceneFileHandle } from '@/io/scene_file/scene_file_session.js';
import type {
  ProjectFileSystem,
  ProjectFileSystemEntry,
  ProjectFileSystemWatchMode,
} from '@/project/fs/project_file_system.js';
import { projectFileTextureMime } from '@/project/fs/project_file_kind.js';
import { projectPathName, projectPathSegments } from '@/project/fs/project_path.js';
import {
  ProjectDesktopFileChannelError,
  projectDesktopFileChannelFetch,
  projectDesktopFileTransportChannelRead,
  projectDesktopFileTransportRpcRead,
  type ProjectDesktopFileChannel,
  type ProjectDesktopFileChannelRead,
} from './project_desktop_file_channel.js';
import type { ProjectDesktopBridge, ProjectDesktopRoot } from './project_desktop_protocol.js';

/** Extensions whose files the scan needs stats for. */
const PROJECT_FILE_SYSTEM_DESKTOP_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'json',
  'vmf',
  'obj',
  'glb',
  'fbx',
];

/** Project path of each handle this file system minted. */
const projectDesktopHandlePaths = new WeakMap<SceneFileHandle, string>();

/**
 * Project folder reached through the desktop app's native file access; the Bun
 * side only accepts folders the user picked and paths inside them.
 */
export class ProjectFileSystemDesktop implements ProjectFileSystem {
  readonly name: string;
  readonly writable = true;
  readonly root: string;
  private readonly bridge: ProjectDesktopBridge;
  private channel: Promise<ProjectDesktopFileChannel | null> | null = null;
  private channelBroken: string | null = null;
  private channelOpens = 0;

  /**
   * Wraps a picked desktop folder.
   *
   * @param bridge Desktop project bridge.
   * @param root Picked folder.
   */
  constructor(bridge: ProjectDesktopBridge, root: ProjectDesktopRoot) {
    this.bridge = bridge;
    this.root = root.root;
    this.name = root.name;
  }

  /**
   * Returns "poll": the desktop bridge compares stats.
   *
   * @returns Watch mode.
   */
  watchMode(): ProjectFileSystemWatchMode {
    return 'poll';
  }

  /**
   * Returns "granted": the user picked the folder in the native dialog.
   *
   * @returns Permission state.
   */
  async permissionQuery(): Promise<PermissionState> {
    return 'granted';
  }

  /**
   * Returns true: the user picked the folder in the native dialog.
   *
   * @returns True.
   */
  async permissionRequest(): Promise<boolean> {
    return true;
  }

  /**
   * Lists a folder's children.
   *
   * @param path Folder path.
   * @param statWanted Tells which names need stats; the extension list
   *   approximates it.
   * @returns Children.
   */
  async directoryList(path: string, statWanted: (name: string) => boolean): Promise<ProjectFileSystemEntry[]> {
    if (path !== '') projectPathSegments(path);
    const entries = await this.bridge.list({
      root: this.root,
      path,
      extensions: PROJECT_FILE_SYSTEM_DESKTOP_EXTENSIONS,
    });
    return entries.map((entry) =>
      entry.kind === 'file' && !statWanted(entry.name) ? { name: entry.name, kind: 'file' } : entry,
    );
  }

  /**
   * Reads a file: through the loopback file channel (plain bytes, nothing
   * decoded on this thread), or through the RPC when the channel cannot be
   * had.
   *
   * @param path File path.
   * @returns File contents.
   */
  async fileRead(path: string): Promise<File> {
    projectPathSegments(path);
    const name = projectPathName(path);
    const type = projectFileTextureMime(name) === 'application/octet-stream' ? '' : projectFileTextureMime(name);
    const served = await this.fileReadChannel(path);
    if (served !== null) return new File([served.blob], name, { type, lastModified: served.lastModified });
    projectDesktopFileTransportRpcRead(this.channelBroken ?? 'no file channel');
    const read = await this.bridge.read({ root: this.root, path });
    return new File([projectDesktopBase64Decode(read.base64)], name, { type, lastModified: read.lastModified });
  }

  /**
   * Returns this folder's file channel (opening it on first use), for code that
   * reads files itself, such as a worker given the channel by message.
   *
   * @returns Channel, or null when reads go through the RPC.
   */
  fileChannel(): Promise<ProjectDesktopFileChannel | null> {
    if (this.channelBroken !== null) return Promise.resolve(null);
    this.channel ??= this.channelOpen();
    return this.channel;
  }

  /**
   * Closes this folder's file channel; the desktop process stops the server
   * when no project uses it. A later read opens it again.
   */
  dispose(): void {
    this.channel = null;
    this.channelBroken = null;
    this.channelRelease();
  }

  /**
   * Reads a file through the channel.
   *
   * @param path File path.
   * @returns Contents and time, or null when the channel is not usable (use the
   *   RPC).
   */
  private async fileReadChannel(path: string): Promise<ProjectDesktopFileChannelRead | null> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const opening = this.fileChannel();
      const channel = await opening;
      if (channel === null) return null;
      try {
        const read = await projectDesktopFileChannelFetch(channel, path);
        projectDesktopFileTransportChannelRead();
        return read;
      } catch (error) {
        if (!(error instanceof ProjectDesktopFileChannelError) || error.kind === 'file') throw error;
        // Refused once: the server may have restarted with a new token; open again (once for all
        // reads that saw the same channel) and retry.
        if (error.kind === 'refused' && attempt === 0) {
          if (this.channel === opening) this.channel = null;
          continue;
        }
        if (this.channelBroken === null) {
          this.channelBroken = error.message;
          this.channelRelease();
        }
        return null;
      }
    }
    return null;
  }

  /**
   * Asks the desktop process for this folder's channel.
   *
   * @returns Channel, or null (the reason is kept for the Debug Menu).
   */
  private async channelOpen(): Promise<ProjectDesktopFileChannel | null> {
    if (typeof this.bridge.fileChannelOpen !== 'function') {
      this.channelBroken = 'the desktop app offers no file channel';
      return null;
    }
    const origin = typeof location === 'undefined' ? '' : location.origin;
    const channel = await this.bridge.fileChannelOpen({ root: this.root, origin }).catch((error: unknown) => {
      this.channelBroken = `opening the file channel failed: ${String(error)}`;
      return null;
    });
    if (channel === null) this.channelBroken ??= 'the desktop app refused to open a file channel';
    else this.channelOpens += 1;
    return channel;
  }

  /** Gives back every opening of the channel this folder made. */
  private channelRelease(): void {
    const opens = this.channelOpens;
    this.channelOpens = 0;
    for (let index = 0; index < opens; index += 1)
      void this.bridge.fileChannelClose({ root: this.root }).catch(() => undefined);
  }

  /**
   * Hashes a file in the desktop process.
   *
   * @param path File path.
   * @returns SHA-256 in lowercase hex.
   */
  async fileHash(path: string): Promise<string> {
    projectPathSegments(path);
    return this.bridge.hash({ root: this.root, path });
  }

  /**
   * Replaces a file atomically.
   *
   * @param path File path.
   * @param data Contents.
   */
  async fileWrite(path: string, data: string | Blob): Promise<void> {
    projectPathSegments(path);
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(await data.arrayBuffer());
    await this.bridge.write({ root: this.root, path, base64: projectDesktopBase64Encode(bytes) });
  }

  /**
   * Returns a handle that writes the file in one atomic write once it is
   * closed.
   *
   * @param path File path.
   * @returns Handle.
   */
  async fileHandle(path: string): Promise<SceneFileHandle> {
    projectPathSegments(path);
    const handle: SceneFileHandle = {
      name: projectPathName(path),
      getFile: () => this.fileRead(path),
      createWritable: async () => {
        const chunks: Uint8Array<ArrayBuffer>[] = [];
        return {
          write: async (chunk) => void chunks.push(new Uint8Array(chunk)),
          close: () => this.fileWrite(path, new Blob(chunks)),
        };
      },
      isSameEntry: async (other) => other === handle,
    };
    projectDesktopHandlePaths.set(handle, path);
    return handle;
  }

  /**
   * Returns the project path of a file handle this file system minted.
   *
   * @param handle File handle.
   * @returns Path, or null when the file is not in this folder.
   */
  async filePath(handle: SceneFileHandle): Promise<string | null> {
    return projectDesktopHandlePaths.get(handle) ?? null;
  }

  /**
   * Renames a file natively.
   *
   * @param path File path.
   * @param name New file name in the same folder.
   */
  async fileRename(path: string, name: string): Promise<void> {
    projectPathSegments(path);
    await this.bridge.rename({ root: this.root, path, name });
  }

  /**
   * Removes a file.
   *
   * @param path File path.
   */
  async fileRemove(path: string): Promise<void> {
    projectPathSegments(path);
    await this.bridge.remove({ root: this.root, path });
  }

  /**
   * Returns null: changes are found by polling.
   *
   * @returns Null.
   */
  async observe(): Promise<null> {
    return null;
  }
}

/**
 * Encodes bytes as base64 in chunks (no call-stack limits for big files).
 *
 * @param bytes Bytes.
 * @returns Base64 text.
 */
export function projectDesktopBase64Encode(bytes: Uint8Array): string {
  let binary = '';
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

/**
 * Decodes base64 text.
 *
 * @param base64 Base64 text.
 * @returns Bytes.
 */
export function projectDesktopBase64Decode(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
