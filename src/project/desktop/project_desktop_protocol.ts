import type { ProjectFileSystemEntry } from '@/project/fs/project_file_system.js';
import type { ProjectDesktopFileChannel } from './project_desktop_file_channel.js';

/** Largest file the desktop bridge reads or writes in one request. */
export const PROJECT_DESKTOP_FILE_BYTES_MAXIMUM = 64 * 1024 * 1024;

/** A project folder the desktop user picked. */
export type ProjectDesktopRoot = {
  /** Absolute folder path; only folders the user picked are accepted. */
  root: string;
  /** Folder name. */
  name: string;
};

/** Addresses one path inside a picked folder. */
export type ProjectDesktopPathParams = {
  root: string;
  path: string;
};

/** Lists a folder, reading stats for the compatible file names. */
export type ProjectDesktopListParams = ProjectDesktopPathParams & {
  /** Lower-case extensions whose files need size and time. */
  extensions: string[];
};

/** File contents sent over the bridge. */
export type ProjectDesktopFile = {
  base64: string;
  lastModified: number;
};

/** Writes a file atomically. */
export type ProjectDesktopWriteParams = ProjectDesktopPathParams & {
  base64: string;
};

/** Opens the file-read channel for one project folder. */
export type ProjectDesktopFileChannelOpenParams = {
  /** Project folder the editor opened. */
  root: string;
  /**
   * The editor page's origin (location.origin); the server answers this origin
   * only.
   */
  origin: string;
};

/** Renames a file inside its folder. */
export type ProjectDesktopRenameParams = ProjectDesktopPathParams & {
  /** New file name in the same folder. */
  name: string;
};

/** Bun-side requests behind the desktop project bridge. */
export type ProjectDesktopRequests = {
  projectPick: { params: undefined; response: ProjectDesktopRoot | null };
  projectLast: { params: undefined; response: ProjectDesktopRoot | null };
  projectList: { params: ProjectDesktopListParams; response: ProjectFileSystemEntry[] };
  projectRead: { params: ProjectDesktopPathParams; response: ProjectDesktopFile };
  projectFileChannelOpen: { params: ProjectDesktopFileChannelOpenParams; response: ProjectDesktopFileChannel | null };
  projectFileChannelClose: { params: { root: string }; response: void };
  projectHash: { params: ProjectDesktopPathParams; response: string };
  projectWrite: { params: ProjectDesktopWriteParams; response: void };
  projectRemove: { params: ProjectDesktopPathParams; response: void };
  projectRename: { params: ProjectDesktopRenameParams; response: void };
};

/** Webview-side bridge to the desktop app's native file access. */
export interface ProjectDesktopBridge {
  pick(): Promise<ProjectDesktopRoot | null>;
  last(): Promise<ProjectDesktopRoot | null>;
  list(params: ProjectDesktopListParams): Promise<ProjectFileSystemEntry[]>;
  read(params: ProjectDesktopPathParams): Promise<ProjectDesktopFile>;
  /**
   * Opens the loopback file-read channel for a project folder (starting the
   * server with a fresh token when none runs), or null when it cannot be had.
   */
  fileChannelOpen(params: ProjectDesktopFileChannelOpenParams): Promise<ProjectDesktopFileChannel | null>;
  /** Closes a folder's channel; the server stops when no folder is open. */
  fileChannelClose(params: { root: string }): Promise<void>;
  hash(params: ProjectDesktopPathParams): Promise<string>;
  write(params: ProjectDesktopWriteParams): Promise<void>;
  remove(params: ProjectDesktopPathParams): Promise<void>;
  rename(params: ProjectDesktopRenameParams): Promise<void>;
}

/** RPC client surface the webview uses to reach the Bun handlers. */
export interface ProjectDesktopRpcClient {
  request: {
    projectPick: () => Promise<ProjectDesktopRoot | null>;
    projectLast: () => Promise<ProjectDesktopRoot | null>;
    projectList: (params: ProjectDesktopListParams) => Promise<ProjectFileSystemEntry[]>;
    projectRead: (params: ProjectDesktopPathParams) => Promise<ProjectDesktopFile>;
    projectFileChannelOpen: (params: ProjectDesktopFileChannelOpenParams) => Promise<ProjectDesktopFileChannel | null>;
    projectFileChannelClose: (params: { root: string }) => Promise<void>;
    projectHash: (params: ProjectDesktopPathParams) => Promise<string>;
    projectWrite: (params: ProjectDesktopWriteParams) => Promise<void>;
    projectRemove: (params: ProjectDesktopPathParams) => Promise<void>;
    projectRename: (params: ProjectDesktopRenameParams) => Promise<void>;
  };
}

declare global {
  interface Window {
    aiworldedProjectBridge?: ProjectDesktopBridge;
  }
}

/**
 * Creates the webview bridge over the desktop RPC client.
 *
 * @param rpc RPC client connected to the Bun process.
 * @returns Project bridge.
 */
export function createProjectDesktopBridge(rpc: ProjectDesktopRpcClient): ProjectDesktopBridge {
  return {
    pick: () => rpc.request.projectPick(),
    last: () => rpc.request.projectLast(),
    list: (params) => rpc.request.projectList(params),
    read: (params) => rpc.request.projectRead(params),
    fileChannelOpen: (params) => rpc.request.projectFileChannelOpen(params),
    fileChannelClose: (params) => rpc.request.projectFileChannelClose(params),
    hash: (params) => rpc.request.projectHash(params),
    write: (params) => rpc.request.projectWrite(params),
    remove: (params) => rpc.request.projectRemove(params),
    rename: (params) => rpc.request.projectRename(params),
  };
}

/**
 * Returns the desktop project bridge when running in the desktop app.
 *
 * @returns Bridge, or null in a browser.
 */
export function projectDesktopBridge(): ProjectDesktopBridge | null {
  return typeof window === 'undefined' ? null : (window.aiworldedProjectBridge ?? null);
}
