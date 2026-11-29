import { PROJECT_EDITOR_HISTORY_DIRECTORY } from '@/project/fs/project_editor_folder.js';
import type { ProjectFileSystem } from '@/project/fs/project_file_system.js';
import {
  PROJECT_HISTORY_DAY_PATTERN,
  PROJECT_HISTORY_RECENT_MS,
  PROJECT_HISTORY_SNAPSHOT_KEEP_MS,
  projectHistoryDay,
  projectHistoryDayExpired,
  projectHistoryIdCreate,
  projectHistoryIdTime,
  projectHistoryPrune,
  type ProjectHistoryEntry,
  type ProjectHistoryEntryKind,
  type ProjectHistoryEntrySource,
} from './project_history_entry.js';
import {
  projectHistoryFileId,
  projectHistoryInfoFromState,
  projectHistoryInfoName,
  projectHistoryInfoParse,
  projectHistoryInfoText,
  projectHistoryStateName,
  projectHistoryStateNameParse,
  projectHistoryStateSuffix,
  projectHistorySuffixKind,
  projectHistoryThumbnailName,
  projectHistoryThumbnailNameIs,
  type ProjectHistoryInfo,
  type ProjectHistoryStateSuffix,
} from './project_history_files.js';
import {
  ProjectHistoryFolderMemory,
  ProjectHistoryFolderProject,
  type ProjectHistoryFolder,
  type ProjectHistoryFolderItem,
} from './project_history_folder.js';
import { PROJECT_HISTORY_INDEX_FILE, projectHistoryMigrate } from './project_history_migration.js';

/** An encoded thumbnail. */
export interface ProjectHistoryThumbnailShot {
  blob: Blob;
}

/** Takes a thumbnail of what the editor shows now. */
export type ProjectHistoryThumbnailCapture = () => Promise<ProjectHistoryThumbnailShot | null>;

/** A save about to be recorded. */
export interface ProjectHistoryRecord {
  kind: ProjectHistoryEntryKind;
  source: ProjectHistoryEntrySource;
  time: number;
  path: string | null;
  title: string | null;
  room: string | null;
  objectCount: number;
  /** State file contents. */
  state: string;
  shot: ProjectHistoryThumbnailShot | null;
}

/** Receives the saves read so far while the day folders are scanned. */
export type ProjectHistoryProgress = (entries: ProjectHistoryEntry[]) => void;

/** State file endings in the order a save found twice is read by. */
const PROJECT_HISTORY_SUFFIX_ORDER: readonly ProjectHistoryStateSuffix[] = ['-p', '', '-a'];

/**
 * Returns the state file of a save, in the folder of its day; its name tells
 * the kind ("-a" autosave, "-p" starred).
 *
 * @param entry Save.
 * @returns File name relative to the history folder.
 */
export function projectHistoryStateFile(entry: Pick<ProjectHistoryEntry, 'day' | 'id' | 'kind' | 'starred'>): string {
  return `${entry.day}/${projectHistoryStateName(entry.id, projectHistoryStateSuffix(entry))}`;
}

/**
 * Returns the thumbnail of a save, in the folder of its day.
 *
 * @param entry Save.
 * @returns File name relative to the history folder.
 */
export function projectHistoryThumbnailFile(entry: Pick<ProjectHistoryEntry, 'day' | 'id'>): string {
  return `${entry.day}/${projectHistoryThumbnailName(entry.id)}`;
}

/**
 * Returns the details file of a save, in the folder of its day.
 *
 * @param entry Save.
 * @returns File name relative to the history folder.
 */
export function projectHistoryInfoFile(entry: Pick<ProjectHistoryEntry, 'day' | 'id'>): string {
  return `${entry.day}/${projectHistoryInfoName(entry.id)}`;
}

/** The state files of one day folder, by save id. */
interface ProjectHistoryDayFiles {
  states: Map<string, ProjectHistoryStateSuffix[]>;
  thumbnails: Set<string>;
  names: string[];
}

/**
 * The saves of a project, read straight from the day folders: there is no
 * shared index, so editors that have the same project open never overwrite each
 * other's list. Each save is its own files (see project_history_files.ts); an
 * editor only writes, renames and deletes the files of the saves it changes,
 * and deleting a file that is already gone is harmless. The retention rules run
 * with every new save over what is on disk at that moment.
 */
export class ProjectHistoryStore {
  readonly folder: ProjectHistoryFolder;
  /**
   * Details by "<day>/<id>". Only the time to keep a save until changes (on
   * unstar), so it is read again before the retention deletes a save by age.
   */
  private readonly infos = new Map<string, ProjectHistoryInfo>();
  private readonly clock: () => number;
  private queue: Promise<unknown> = Promise.resolve();
  private migration: Promise<void> | null = null;
  private readonly listeners = new Set<() => void>();

  /**
   * Creates the store.
   *
   * @param folder History folder.
   * @param clock Clock for the time an unstarred save is kept until.
   */
  constructor(folder: ProjectHistoryFolder, clock: () => number = () => Date.now()) {
    this.folder = folder;
    this.clock = clock;
  }

  /**
   * Calls a listener after every change (a new save with what the retention
   * rules dropped, a star, a deletion) has been written.
   *
   * @param listener Listener.
   * @returns Stops listening.
   */
  listen(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /**
   * Reads every save from the day folders, newest day first and each day newest
   * first. Saves whose state file is missing or unreadable are left out.
   *
   * @param progress Receives the saves read so far after each day folder.
   * @returns Saves.
   */
  entries(progress?: ProjectHistoryProgress): Promise<ProjectHistoryEntry[]> {
    return this.scan(progress, null);
  }

  /**
   * Reads every save from the day folders.
   *
   * @param progress Receives the saves read so far after each day folder.
   * @param strays Receives the details files and pictures that have no state
   *   file, or null.
   * @returns Saves.
   */
  private async scan(
    progress: ProjectHistoryProgress | undefined,
    strays: { day: string; name: string }[] | null,
  ): Promise<ProjectHistoryEntry[]> {
    const top = await this.folder.list('');
    if (top.some((item) => item.kind === 'file' && item.name === PROJECT_HISTORY_INDEX_FILE)) await this.migrate();
    const days = top
      .filter((item) => item.kind === 'directory' && PROJECT_HISTORY_DAY_PATTERN.test(item.name))
      .map((item) => item.name)
      .sort((left, right) => right.localeCompare(left));
    const entries: ProjectHistoryEntry[] = [];
    for (const day of days) {
      const files = await this.dayFiles(day);
      for (const name of files.names) {
        const id = projectHistoryFileId(name);
        if (id !== null && projectHistoryStateNameParse(name) === null && !files.states.has(id))
          strays?.push({ day, name });
      }
      entries.push(...(await this.dayEntries(day, files)));
      progress?.(entries.map((entry) => ({ ...entry })));
    }
    return entries.map((entry) => ({ ...entry }));
  }

  /**
   * Records a save, then removes the saves the retention rules drop.
   *
   * @param record Save to record.
   * @param now Current time for the retention rules.
   * @returns Copy of the new save.
   */
  add(record: ProjectHistoryRecord, now = record.time): Promise<ProjectHistoryEntry> {
    return this.change(async () => {
      const day = projectHistoryDay(record.time);
      const used = new Set((await this.folder.list(day)).flatMap((item) => projectHistoryFileId(item.name) ?? []));
      const entry: ProjectHistoryEntry = {
        id: projectHistoryIdCreate(used, record.time),
        day,
        kind: record.kind,
        starred: false,
        time: record.time,
        source: record.source,
        path: record.path,
        title: record.title,
        room: record.source === 'room' ? (record.room ?? '') : null,
        objectCount: record.objectCount,
        thumbnail: record.shot !== null,
      };
      await this.folder.write(projectHistoryStateFile(entry), record.state);
      await this.folder.write(projectHistoryInfoFile(entry), projectHistoryInfoText(entry));
      if (record.shot !== null) await this.folder.write(projectHistoryThumbnailFile(entry), record.shot.blob);
      this.infos.set(`${day}/${entry.id}`, { ...entry, keepUntil: null });
      const strays: { day: string; name: string }[] = [];
      const entries = await this.scan(undefined, strays);
      await this.straysRemove(strays, now);
      const aged = entries.filter(
        (item) =>
          !item.starred &&
          (now - item.time > PROJECT_HISTORY_SNAPSHOT_KEEP_MS || projectHistoryDayExpired(item.day, now)),
      );
      await Promise.all(aged.map((item) => this.infoReread(item)));
      const keepUntil = (item: ProjectHistoryEntry) => this.infos.get(`${item.day}/${item.id}`)?.keepUntil ?? null;
      await this.filesRemove(projectHistoryPrune(entries, now, keepUntil), now);
      return { ...entry };
    });
  }

  /**
   * Stars or unstars a save by renaming its state file: a starred save ends in
   * "-p", an unstarred one becomes a plain snapshot. Unstarring first writes
   * into the save's details to keep it for {@link PROJECT_HISTORY_RECENT_MS}, so
   * the retention does not delete an old snapshot right away.
   *
   * @param entry Save.
   * @param starred Whether to star it.
   * @returns Copy of the changed save, or null when it is gone.
   */
  star(entry: Pick<ProjectHistoryEntry, 'day' | 'id'>, starred: boolean): Promise<ProjectHistoryEntry | null> {
    return this.change(async () => {
      const files = await this.dayFiles(entry.day);
      const suffix = projectHistorySuffixPreferred(files.states.get(entry.id));
      if (suffix === null) return null;
      const target: ProjectHistoryStateSuffix = starred ? '-p' : suffix === '-p' ? '' : suffix;
      if (target === suffix)
        return (await this.dayEntries(entry.day, files)).find((item) => item.id === entry.id) ?? null;
      if (suffix === '-p') {
        const info = await this.info(entry.day, entry.id, suffix);
        if (info !== null) {
          const kept = { ...info, keepUntil: this.clock() + PROJECT_HISTORY_RECENT_MS };
          await this.folder.write(projectHistoryInfoFile(entry), projectHistoryInfoText(kept));
          this.infos.set(`${entry.day}/${entry.id}`, kept);
        }
      }
      const from = `${entry.day}/${projectHistoryStateName(entry.id, suffix)}`;
      const renamed = await this.folder.rename(from, projectHistoryStateName(entry.id, target)).then(
        () => true,
        () => false,
      );
      if (!renamed) return null;
      files.states.set(entry.id, [target]);
      return (await this.dayEntries(entry.day, files)).find((item) => item.id === entry.id) ?? null;
    });
  }

  /**
   * Deletes a save and its files.
   *
   * @param entry Save.
   * @returns True when it existed.
   */
  remove(entry: Pick<ProjectHistoryEntry, 'day' | 'id'>): Promise<boolean> {
    return this.change(async () => {
      const files = await this.dayFiles(entry.day);
      const suffixes = files.states.get(entry.id) ?? [];
      for (const suffix of suffixes)
        await this.folder.remove(`${entry.day}/${projectHistoryStateName(entry.id, suffix)}`);
      await this.folder.remove(projectHistoryInfoFile(entry));
      await this.folder.remove(projectHistoryThumbnailFile(entry));
      if (files.states.size === (suffixes.length > 0 ? 1 : 0)) await this.folder.remove(entry.day);
      return suffixes.length > 0;
    });
  }

  /**
   * Reads a save's state file, also when another editor renamed it since it was
   * listed.
   *
   * @param entry Save.
   * @returns Contents, or null.
   */
  async stateRead(entry: Pick<ProjectHistoryEntry, 'day' | 'id' | 'kind' | 'starred'>): Promise<Blob | null> {
    const first = projectHistoryStateSuffix(entry);
    for (const suffix of [first, ...PROJECT_HISTORY_SUFFIX_ORDER.filter((item) => item !== first)]) {
      const blob = await this.folder.read(`${entry.day}/${projectHistoryStateName(entry.id, suffix)}`);
      if (blob !== null) return blob;
    }
    return null;
  }

  /**
   * Reads a save's thumbnail.
   *
   * @param entry Save.
   * @returns Image, or null.
   */
  thumbnailRead(entry: Pick<ProjectHistoryEntry, 'day' | 'id'>): Promise<Blob | null> {
    return this.folder.read(projectHistoryThumbnailFile(entry));
  }

  /**
   * Converts the index of an older version once, also when asked for twice at
   * the same time.
   */
  private async migrate(): Promise<void> {
    this.migration ??= projectHistoryMigrate(this.folder).finally(() => (this.migration = null));
    await this.migration;
  }

  /**
   * Lists the files of a day folder.
   *
   * @param day Day key.
   * @returns State files by id, pictures and all names.
   */
  private async dayFiles(day: string): Promise<ProjectHistoryDayFiles> {
    const items: ProjectHistoryFolderItem[] = await this.folder.list(day);
    const files: ProjectHistoryDayFiles = { states: new Map(), thumbnails: new Set(), names: [] };
    for (const item of items) {
      if (item.kind !== 'file') continue;
      files.names.push(item.name);
      const state = projectHistoryStateNameParse(item.name);
      if (state !== null) files.states.set(state.id, [...(files.states.get(state.id) ?? []), state.suffix]);
      else if (projectHistoryThumbnailNameIs(item.name)) files.thumbnails.add(projectHistoryFileId(item.name)!);
    }
    return files;
  }

  /**
   * Builds the saves of one day folder from its files, newest first.
   *
   * @param day Day key.
   * @param files Files of the day.
   * @returns Saves whose details could be read.
   */
  private async dayEntries(day: string, files: ProjectHistoryDayFiles): Promise<ProjectHistoryEntry[]> {
    const found = await Promise.all(
      [...files.states].map(async ([id, suffixes]): Promise<ProjectHistoryEntry | null> => {
        const suffix = projectHistorySuffixPreferred(suffixes)!;
        const info = await this.info(day, id, suffix);
        if (info === null) return null;
        const { time, source, path, title, room, objectCount } = info;
        const kind = projectHistorySuffixKind(suffix);
        return { id, day, ...kind, time, source, path, title, room, objectCount, thumbnail: files.thumbnails.has(id) };
      }),
    );
    return found
      .filter((entry): entry is ProjectHistoryEntry => entry !== null)
      .sort((left, right) => right.time - left.time || right.id.localeCompare(left.id));
  }

  /**
   * Reads a save's details once: from its details file, else from its state.
   *
   * @param day Day key.
   * @param id Save id.
   * @param suffix State file ending.
   * @returns Details, or null when neither can be read.
   */
  private async info(day: string, id: string, suffix: ProjectHistoryStateSuffix): Promise<ProjectHistoryInfo | null> {
    const key = `${day}/${id}`;
    const known = this.infos.get(key);
    if (known !== undefined) return known;
    const file = await this.folder.read(projectHistoryInfoFile({ day, id }));
    let info = file === null ? null : projectHistoryInfoParse(await file.text());
    if (info === null) {
      const state = await this.folder.read(`${day}/${projectHistoryStateName(id, suffix)}`);
      info = state === null ? null : projectHistoryInfoFromState(await state.text());
    }
    if (info !== null) this.infos.set(key, info);
    return info;
  }

  /**
   * Deletes details files and pictures whose save has no state file. A save
   * writes its state file first and its details and picture after it, and a
   * pruned save loses its state file first, so such a file is left over from a
   * save that was cut short or half deleted. One whose save time (from its id)
   * is less than {@link PROJECT_HISTORY_RECENT_MS} ago stays, in case its state
   * file is still on its way (a folder synced between computers).
   *
   * @param strays Files without a state file.
   * @param now Current time.
   */
  private async straysRemove(strays: readonly { day: string; name: string }[], now: number): Promise<void> {
    for (const { day, name } of strays) {
      const time = projectHistoryIdTime(projectHistoryFileId(name) ?? '');
      if (time === null || now - time < PROJECT_HISTORY_RECENT_MS) continue;
      await this.folder.remove(`${day}/${name}`);
    }
  }

  /**
   * Reads a save's details file again (another editor may have unstarred it),
   * keeping the known details when it cannot be read.
   *
   * @param entry Save.
   */
  private async infoReread(entry: Pick<ProjectHistoryEntry, 'day' | 'id'>): Promise<void> {
    const file = await this.folder.read(projectHistoryInfoFile(entry));
    const info = file === null ? null : projectHistoryInfoParse(await file.text());
    if (info !== null) this.infos.set(`${entry.day}/${entry.id}`, info);
  }

  /**
   * Runs a change after the ones before it, then tells the listeners.
   *
   * @param change Change.
   * @returns What the change returned.
   */
  private change<T>(change: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const result = await change();
      this.listeners.forEach((listener) => listener());
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  /**
   * Deletes the files of dropped saves (only the state file that was listed, so
   * a save another editor starred meanwhile stays), then empties and removes a
   * day folder that has no save left: fully when the day is past the retention,
   * otherwise only when nothing else is in it.
   *
   * @param removed Saves to drop.
   * @param now Current time for the retention.
   */
  private async filesRemove(removed: readonly ProjectHistoryEntry[], now: number): Promise<void> {
    for (const entry of removed) {
      await this.folder.remove(projectHistoryStateFile(entry));
      this.infos.delete(`${entry.day}/${entry.id}`);
    }
    for (const day of new Set(removed.map((entry) => entry.day))) {
      const files = await this.dayFiles(day);
      for (const entry of removed.filter((item) => item.day === day && !files.states.has(item.id))) {
        await this.folder.remove(projectHistoryInfoFile(entry));
        await this.folder.remove(projectHistoryThumbnailFile(entry));
      }
      if (files.states.size > 0) continue;
      if (projectHistoryDayExpired(day, now))
        for (const name of files.names)
          if (projectHistoryFileId(name) !== null) await this.folder.remove(`${day}/${name}`);
      await this.folder.remove(day);
    }
  }
}

/**
 * Picks the state file a save is read from when it has more than one (a rename
 * that was cut short): starred, then snapshot, then autosave.
 *
 * @param suffixes Endings found.
 * @returns Ending, or null when there is none.
 */
function projectHistorySuffixPreferred(
  suffixes: readonly ProjectHistoryStateSuffix[] | undefined,
): ProjectHistoryStateSuffix | null {
  return PROJECT_HISTORY_SUFFIX_ORDER.find((suffix) => suffixes?.includes(suffix)) ?? null;
}

/** Stores of each project folder, so every user of it in this editor shares one. */
const projectHistoryStores = new WeakMap<ProjectFileSystem, ProjectHistoryStore>();

/**
 * Returns the shared store of a project folder.
 *
 * @param fileSystem Project folder.
 * @returns Store.
 */
export function projectHistoryStoreFor(fileSystem: ProjectFileSystem): ProjectHistoryStore {
  let store = projectHistoryStores.get(fileSystem);
  if (store === undefined) {
    store = new ProjectHistoryStore(new ProjectHistoryFolderProject(fileSystem, PROJECT_EDITOR_HISTORY_DIRECTORY));
    projectHistoryStores.set(fileSystem, store);
  }
  return store;
}

/**
 * Creates a store kept in memory, for a room while no project folder is open.
 *
 * @returns Store.
 */
export function projectHistoryStoreMemory(): ProjectHistoryStore {
  return new ProjectHistoryStore(new ProjectHistoryFolderMemory());
}
