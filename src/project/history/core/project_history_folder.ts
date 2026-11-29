import type { ProjectFileSystem } from '@/project/fs/project_file_system.js';
import { projectPathJoin } from '@/project/fs/project_path.js';

/** One child of a history folder. */
export interface ProjectHistoryFolderItem {
  name: string;
  kind: 'file' | 'directory';
  /** Last modification time of a file in a day folder, when known. */
  lastModified?: number;
}

/** Where the saves keep their files: one folder per day. */
export interface ProjectHistoryFolder {
  /**
   * Lists the children of a folder, with the modification time of the files in
   * a day folder.
   *
   * @param name Folder name ("" for the history folder itself).
   * @returns Children; empty when the folder is missing.
   */
  list(name: string): Promise<ProjectHistoryFolderItem[]>;
  /**
   * Reads a file.
   *
   * @param name File name.
   * @returns Contents, or null when missing or unreadable.
   */
  read(name: string): Promise<Blob | null>;
  /**
   * Writes a file, replacing it.
   *
   * @param name File name.
   * @param data Contents.
   */
  write(name: string, data: string | Blob): Promise<void>;
  /**
   * Removes a file or an empty folder; a missing one is no error.
   *
   * @param name File name.
   */
  remove(name: string): Promise<void>;
}

/** The history folder inside the project folder. */
export class ProjectHistoryFolderProject implements ProjectHistoryFolder {
  readonly fileSystem: ProjectFileSystem;
  readonly path: string;

  /**
   * Creates the folder view.
   *
   * @param fileSystem Project folder.
   * @param path Project-relative history folder.
   */
  constructor(fileSystem: ProjectFileSystem, path: string) {
    this.fileSystem = fileSystem;
    this.path = path;
  }

  /**
   * Lists a folder of the history folder.
   *
   * @param name Folder name ("" for the history folder).
   * @returns Children.
   */
  async list(name: string): Promise<ProjectHistoryFolderItem[]> {
    const path = name === '' ? this.path : projectPathJoin(this.path, name);
    const entries = await this.fileSystem.directoryList(path, () => name !== '').catch(() => []);
    return entries.map((entry) => {
      const item: ProjectHistoryFolderItem = { name: entry.name, kind: entry.kind };
      if (entry.lastModified !== undefined) item.lastModified = entry.lastModified;
      return item;
    });
  }

  /**
   * Reads a file of the history folder.
   *
   * @param name File name.
   * @returns Contents, or null.
   */
  async read(name: string): Promise<Blob | null> {
    return this.fileSystem.fileRead(projectPathJoin(this.path, name)).catch(() => null);
  }

  /**
   * Writes a file into the history folder.
   *
   * @param name File name.
   * @param data Contents.
   */
  async write(name: string, data: string | Blob): Promise<void> {
    await this.fileSystem.fileWrite(projectPathJoin(this.path, name), data);
  }

  /**
   * Removes a file of the history folder.
   *
   * @param name File name.
   */
  async remove(name: string): Promise<void> {
    await this.fileSystem.fileRemove(projectPathJoin(this.path, name)).catch(() => undefined);
  }
}

/** A history folder kept in memory, for a room while no project folder is open. */
export class ProjectHistoryFolderMemory implements ProjectHistoryFolder {
  private readonly files = new Map<string, Blob>();
  private readonly modified = new Map<string, number>();
  private readonly clock: (() => number) | null;

  /**
   * Creates an empty folder.
   *
   * @param clock Clock for the files' modification times; without one they have
   *   none.
   */
  constructor(clock: (() => number) | null = null) {
    this.clock = clock;
  }

  /**
   * Lists the kept files and folders below a folder.
   *
   * @param name Folder name ("" for the top).
   * @returns Children.
   */
  async list(name: string): Promise<ProjectHistoryFolderItem[]> {
    const prefix = name === '' ? '' : `${name}/`;
    const items = new Map<string, ProjectHistoryFolderItem>();
    for (const key of this.files.keys()) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      const slash = rest.indexOf('/');
      const child = slash < 0 ? rest : rest.slice(0, slash);
      const item: ProjectHistoryFolderItem = { name: child, kind: slash < 0 ? 'file' : 'directory' };
      const modified = this.modified.get(key);
      if (slash < 0 && modified !== undefined) item.lastModified = modified;
      items.set(child, item);
    }
    return [...items.values()];
  }

  /**
   * Returns a kept file.
   *
   * @param name File name.
   * @returns Contents, or null.
   */
  async read(name: string): Promise<Blob | null> {
    return this.files.get(name) ?? null;
  }

  /**
   * Keeps a file.
   *
   * @param name File name.
   * @param data Contents.
   */
  async write(name: string, data: string | Blob): Promise<void> {
    this.files.set(name, typeof data === 'string' ? new Blob([data]) : data);
    if (this.clock !== null) this.modified.set(name, this.clock());
  }

  /**
   * Forgets a file, or a folder with nothing left in it.
   *
   * @param name File or folder name.
   */
  async remove(name: string): Promise<void> {
    if ([...this.files.keys()].some((file) => file.startsWith(`${name}/`))) return;
    this.files.delete(name);
    this.modified.delete(name);
  }
}
