import type { ProjectAutosaveDocument } from '@/project/autosave/project_autosave_files.js';
import { projectHistoryDocumentParse } from './core/project_history_document.js';
import type { ProjectFileSystem } from '@/project/fs/project_file_system.js';
import { projectHistoryEntryName, type ProjectHistoryEntry } from './core/project_history_entry.js';
import { projectHistoryStoreFor, type ProjectHistoryStore } from './core/project_history_store.js';
import type { ProjectHistoryRoom } from './project_history_room.js';
import { DialogProjectHistory } from './ui/dialog_project_history.js';
import { dialogProjectHistoryClock } from './ui/dialog_project_history_text.js';
import type { DialogProjectHistoryResult, DialogProjectHistorySource } from './ui/dialog_project_history_types.js';

/** What the Level History needs from the level autosave. */
export interface ControllerProjectHistoryAutosave {
  /** Writes pending changes now. */
  flush(): Promise<void>;
}

/** What the Level History needs from the editor. */
export interface ControllerProjectHistoryHost {
  container: HTMLElement;
  /** Open project folder. */
  fileSystem(): ProjectFileSystem | null;
  autosave: ControllerProjectHistoryAutosave;
  /**
   * Loads a saved level state into the editor.
   *
   * @param document Saved state.
   */
  restore(document: ProjectAutosaveDocument): Promise<boolean>;
  /** The room this client is in, or null. */
  room(): ProjectHistoryRoom | null;
  /** Whether this client is in any room. */
  inRoom(): boolean;
}

/**
 * The Level History: every save of the project's levels and rooms, by day, with
 * or without a room.
 */
export class ControllerProjectHistory {
  private readonly host: ControllerProjectHistoryHost;
  /** Store each listed save came from, by its key. */
  private stores = new Map<string, ProjectHistoryStore>();
  /** Stores read by the last listing. */
  private listed: ProjectHistoryStore[] = [];
  /** Stops listening to the listed stores. */
  private unlisten: (() => void) | null = null;
  private readonly watchers = new Set<() => void>();
  private readonly thumbnails = new Map<string, Promise<string | null>>();
  private dialog: DialogProjectHistory | null = null;

  /**
   * Creates the controller.
   *
   * @param host Editor services.
   */
  constructor(host: ControllerProjectHistoryHost) {
    this.host = host;
  }

  /**
   * Returns whether the Level History can open: with a writable project, or
   * while in a room.
   *
   * @returns True when available.
   */
  available(): boolean {
    if (this.host.room() !== null) return true;
    return this.host.fileSystem()?.writable === true && !this.host.inRoom();
  }

  /** Opens the Level History. */
  async open(): Promise<void> {
    if (!this.available() || this.dialog !== null) return;
    this.dialog = new DialogProjectHistory(this.host.container, this.source());
    await this.dialog.open();
    this.dialog = null;
  }

  /**
   * Reads every save of the project, and of the room when it is kept apart in
   * memory. The project's day folders are scanned one after the other.
   *
   * @param progress Receives the saves read so far, while they come in.
   * @returns Saves.
   */
  async entries(progress?: (entries: ProjectHistoryEntry[]) => void): Promise<ProjectHistoryEntry[]> {
    const stores: ProjectHistoryStore[] = [];
    const room = this.host.room();
    const fileSystem = this.host.fileSystem();
    if (room !== null) stores.push(await room.store());
    if (fileSystem !== null && !(this.host.inRoom() && room === null)) {
      const store = projectHistoryStoreFor(fileSystem);
      if (!stores.includes(store)) stores.push(store);
    }
    const keys = new Map<string, ProjectHistoryStore>();
    this.stores = keys;
    this.storesListen(stores);
    const entries: ProjectHistoryEntry[] = [];
    for (const store of stores) {
      const before = entries.length;
      const add = (list: ProjectHistoryEntry[]) => {
        entries.splice(before, entries.length - before, ...list);
        for (const entry of list) keys.set(this.saveKey(entry), store);
      };
      add(
        await store.entries((list) => {
          add(list);
          progress?.([...entries]);
        }),
      );
    }
    return entries;
  }

  /**
   * Calls a listener whenever a listed store changes.
   *
   * @param listener Listener.
   * @returns Stops listening.
   */
  watch(listener: () => void): () => void {
    this.watchers.add(listener);
    return () => {
      this.watchers.delete(listener);
      if (this.watchers.size === 0) this.storesListen([]);
    };
  }

  /**
   * Listens to the stores the listing read, while anyone watches.
   *
   * @param stores Stores.
   */
  private storesListen(stores: ProjectHistoryStore[]): void {
    const wanted = this.watchers.size === 0 ? [] : stores;
    if (wanted.length === this.listed.length && wanted.every((store, index) => store === this.listed[index])) return;
    this.unlisten?.();
    this.listed = wanted;
    const stops = wanted.map((store) => store.listen(() => this.watchers.forEach((watcher) => watcher())));
    this.unlisten = stops.length === 0 ? null : () => stops.forEach((stop) => stop());
  }

  /**
   * Builds what the dialog reads and does.
   *
   * @returns Dialog source.
   */
  private source(): DialogProjectHistorySource {
    return {
      entries: () => this.entries(),
      thumbnail: (entry) => this.thumbnail(entry),
      release: () => this.release(),
      restore: (entry) => this.guard(() => this.restore(entry)),
      star: (entry, starred) => this.guard(() => this.star(entry, starred)),
      remove: (entry) => this.guard(() => this.remove(entry)),
      watch: (listener) => this.watch(listener),
    };
  }

  /**
   * Runs an action and turns a failure into a status line.
   *
   * @param run Action.
   * @returns Outcome.
   */
  private async guard(run: () => Promise<DialogProjectHistoryResult>): Promise<DialogProjectHistoryResult> {
    try {
      return await run();
    } catch (error) {
      return { message: `Level History: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  /**
   * Returns the store of a listed save.
   *
   * @param entry Save.
   * @returns Store.
   * @throws {Error} When the save is no longer listed.
   */
  private store(entry: ProjectHistoryEntry): ProjectHistoryStore {
    const store = this.stores.get(this.saveKey(entry));
    if (store === undefined) throw new Error('This save is no longer available.');
    return store;
  }

  /**
   * Loads a save's thumbnail once per dialog.
   *
   * @param entry Save.
   * @returns Object URL, or null.
   */
  thumbnail(entry: ProjectHistoryEntry): Promise<string | null> {
    const key = this.saveKey(entry);
    let url = this.thumbnails.get(key);
    if (url === undefined) {
      const store = this.stores.get(key);
      if (entry.thumbnail && store === undefined) return Promise.resolve(null);
      const read = !entry.thumbnail || store === undefined ? Promise.resolve(null) : store.thumbnailRead(entry);
      url = read.catch(() => null).then((blob) => (blob === null ? null : URL.createObjectURL(blob)));
      this.thumbnails.set(key, url);
    }
    return url;
  }

  /**
   * Keys a save across listings.
   *
   * @param entry Save.
   * @returns Key.
   */
  private saveKey(entry: ProjectHistoryEntry): string {
    return `${entry.source}/${entry.room ?? ''}/${entry.id}`;
  }

  /** Frees the thumbnail URLs of the closed dialog. */
  private release(): void {
    for (const url of this.thumbnails.values()) void url.then((value) => value !== null && URL.revokeObjectURL(value));
    this.thumbnails.clear();
  }

  /**
   * Loads a save into the editor, after saving the changes it holds. In a room
   * every save is refused, so a room is never rolled back for everyone.
   *
   * @param entry Save.
   * @returns Outcome.
   */
  async restore(entry: ProjectHistoryEntry): Promise<DialogProjectHistoryResult> {
    if (this.host.inRoom()) return { message: 'Leave the room to load a save.' };
    await this.host.autosave.flush();
    const blob = await this.store(entry).stateRead(entry);
    const document = blob === null ? null : await projectHistoryDocumentParse(await blob.text());
    if (document === null) return { message: 'This save could not be read.' };
    if (!(await this.host.restore(document))) return { message: 'The save was not restored.' };
    return {
      message: `Restored ${projectHistoryEntryName(entry)} from ${dialogProjectHistoryClock(entry.time)}.`,
    };
  }

  /**
   * Stars or unstars a save.
   *
   * @param entry Save.
   * @param starred Whether to star it.
   * @returns Outcome.
   */
  async star(entry: ProjectHistoryEntry, starred: boolean): Promise<DialogProjectHistoryResult> {
    const changed = await this.store(entry).star(entry, starred);
    if (changed === null) return { message: 'This save is gone.' };
    if (starred) return { message: 'Starred. This save is never deleted.' };
    return { message: 'Unstarred. This save is deleted after 14 days.' };
  }

  /**
   * Deletes a save.
   *
   * @param entry Save.
   * @returns Outcome.
   */
  async remove(entry: ProjectHistoryEntry): Promise<DialogProjectHistoryResult> {
    await this.store(entry).remove(entry);
    const key = this.saveKey(entry);
    const url = this.thumbnails.get(key);
    this.thumbnails.delete(key);
    await url?.then((value) => value !== null && URL.revokeObjectURL(value));
    return { message: `Deleted the save from ${dialogProjectHistoryClock(entry.time)}.` };
  }
}
