import type { SceneFileHandle } from '@/io/scene_file/scene_file_session.js';
import type {
  ProjectFileSystem,
  ProjectFileSystemEntry,
  ProjectFileSystemWatchMode,
} from '@/project/fs/project_file_system.js';
import { projectFileTextureMime } from '@/project/fs/project_file_kind.js';
import { projectPathName, projectPathSegments } from '@/project/fs/project_path.js';
import {
  PROJECT_DESKTOP_FILE_TIME_HEADER,
  type ProjectDesktopBridge,
  type ProjectDesktopRoot,
} from './project_desktop_protocol.js';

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
  private fileServer: Promise<string | null> | null = null;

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
   * Reads a file.
   *
   * @param path File path.
   * @returns File contents.
   */
  async fileRead(path: string): Promise<File> {
    projectPathSegments(path);
    const served = await this.fileFetch(path);
    const read = served === null ? await this.bridge.read({ root: this.root, path }) : null;
    const name = projectPathName(path);
    return new File([read === null ? served!.blob : projectDesktopBase64Decode(read.base64)], name, {
      type: projectFileTextureMime(name) === 'application/octet-stream' ? '' : projectFileTextureMime(name),
      lastModified: read?.lastModified ?? served!.lastModified,
    });
  }

  /**
   * Reads a file as bytes from the desktop process's file server.
   *
   * @param path File path.
   * @returns Contents and time, or null when the server cannot be reached.
   */
  private async fileFetch(path: string): Promise<{ blob: Blob; lastModified: number } | null> {
    this.fileServer ??= this.bridge.fileServer().catch(() => null);
    const server = await this.fileServer;
    if (server === null) return null;
    const query = new URLSearchParams({ root: this.root, path });
    const response = await fetch(`${server}?${query}`, { cache: 'no-store' }).catch(() => null);
    if (response === null) return null;
    if (!response.ok) throw new Error(`Cannot read ${path}`);
    return {
      blob: await response.blob(),
      lastModified: Number(response.headers.get(PROJECT_DESKTOP_FILE_TIME_HEADER)),
    };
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
