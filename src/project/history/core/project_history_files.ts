import { PROJECT_AUTOSAVE_FORMAT } from '@/project/autosave/project_autosave_files.js';
import {
  projectHistoryTitle,
  type ProjectHistoryEntry,
  type ProjectHistoryEntryKind,
  type ProjectHistoryEntrySource,
} from './project_history_entry.js';

/**
 * The files of one save, all in the folder of its day and named after its id:
 *
 *     <id>-a.json      state of an autosave
 *     <id>.json        state of a snapshot
 *     <id>-p.json      state of a starred (persistent) save
 *     <id>.info.json   name, level or room, time and object count
 *     <id>.webp        picture
 *
 * The state file's name tells the kind, so starring is one rename and every
 * editor only ever writes, renames and deletes the files of its own saves. A
 * save writes its state file first and is deleted state file first, so details
 * or a picture without a state file are left over and get cleaned up.
 */

/** Name ending of a save's state file: autosave, snapshot or starred. */
export type ProjectHistoryStateSuffix = '-a' | '' | '-p';

/** A state file name split into its id and kind. */
export interface ProjectHistoryStateName {
  id: string;
  suffix: ProjectHistoryStateSuffix;
}

/** Save id inside a file name: a local time stamp plus an optional counter. */
const PROJECT_HISTORY_FILE_ID = String.raw`\d{8}-\d{6}-\d{3}(?:-\d{1,4})?`;

/** State file names. */
const PROJECT_HISTORY_STATE_NAME = new RegExp(`^(${PROJECT_HISTORY_FILE_ID})(-a|-p)?\\.json$`);

/** Details file names. */
const PROJECT_HISTORY_INFO_NAME = new RegExp(`^(${PROJECT_HISTORY_FILE_ID})\\.info\\.json$`);

/** Picture file names. */
const PROJECT_HISTORY_THUMBNAIL_NAME = new RegExp(`^(${PROJECT_HISTORY_FILE_ID})\\.webp$`);

/** Format marker of a save's details file. */
export const PROJECT_HISTORY_INFO_FORMAT = 'aiworlded-history-save';

/** What a save's details file holds. */
export interface ProjectHistoryInfo {
  time: number;
  source: ProjectHistoryEntrySource;
  path: string | null;
  title: string | null;
  room: string | null;
  objectCount: number;
  /**
   * Time in milliseconds before which the retention never deletes the save (set
   * when it is unstarred), or null.
   */
  keepUntil: number | null;
}

/**
 * Returns the state file ending of a kind.
 *
 * @param entry Kind and star.
 * @returns Ending before ".json".
 */
export function projectHistoryStateSuffix(
  entry: Pick<ProjectHistoryEntry, 'kind' | 'starred'>,
): ProjectHistoryStateSuffix {
  if (entry.starred) return '-p';
  return entry.kind === 'autosave' ? '-a' : '';
}

/**
 * Returns the kind and star a state file ending stands for.
 *
 * @param suffix Ending.
 * @returns Kind and star.
 */
export function projectHistorySuffixKind(suffix: ProjectHistoryStateSuffix): {
  kind: ProjectHistoryEntryKind;
  starred: boolean;
} {
  return { kind: suffix === '-a' ? 'autosave' : 'snapshot', starred: suffix === '-p' };
}

/**
 * Names a state file inside its day folder.
 *
 * @param id Save id.
 * @param suffix Ending.
 * @returns File name.
 */
export function projectHistoryStateName(id: string, suffix: ProjectHistoryStateSuffix): string {
  return `${id}${suffix}.json`;
}

/**
 * Reads a state file name.
 *
 * @param name File name.
 * @returns Id and ending, or null for other files.
 */
export function projectHistoryStateNameParse(name: string): ProjectHistoryStateName | null {
  const match = PROJECT_HISTORY_STATE_NAME.exec(name);
  if (match === null) return null;
  return { id: match[1]!, suffix: (match[2] ?? '') as ProjectHistoryStateSuffix };
}

/**
 * Names a save's details file inside its day folder.
 *
 * @param id Save id.
 * @returns File name.
 */
export function projectHistoryInfoName(id: string): string {
  return `${id}.info.json`;
}

/**
 * Names a save's picture inside its day folder.
 *
 * @param id Save id.
 * @returns File name.
 */
export function projectHistoryThumbnailName(id: string): string {
  return `${id}.webp`;
}

/**
 * Returns the save id a file of a day folder belongs to.
 *
 * @param name File name.
 * @returns Id, or null for files that are not a save's.
 */
export function projectHistoryFileId(name: string): string | null {
  return (
    projectHistoryStateNameParse(name)?.id ??
    PROJECT_HISTORY_INFO_NAME.exec(name)?.[1] ??
    PROJECT_HISTORY_THUMBNAIL_NAME.exec(name)?.[1] ??
    null
  );
}

/**
 * Tells whether a file of a day folder is a save's picture.
 *
 * @param name File name.
 * @returns True for "<id>.webp".
 */
export function projectHistoryThumbnailNameIs(name: string): boolean {
  return PROJECT_HISTORY_THUMBNAIL_NAME.test(name);
}

/**
 * Writes the text of a save's details file.
 *
 * @param info Details.
 * @returns File text.
 */
export function projectHistoryInfoText(
  info: Omit<ProjectHistoryInfo, 'keepUntil'> & { keepUntil?: number | null },
): string {
  const { time, source, path, title, room, objectCount } = info;
  const keepUntil = info.keepUntil ?? null;
  return JSON.stringify({
    format: PROJECT_HISTORY_INFO_FORMAT,
    version: 1,
    time,
    source,
    path,
    title,
    room,
    objectCount,
    ...(keepUntil === null ? {} : { keepUntil }),
  });
}

/**
 * Parses a save's details file.
 *
 * @param contents File text.
 * @returns Details, or null when the file is not valid.
 */
export function projectHistoryInfoParse(contents: string): ProjectHistoryInfo | null {
  try {
    const value = JSON.parse(contents) as Record<string, unknown> | null;
    if (value?.['format'] !== PROJECT_HISTORY_INFO_FORMAT) return null;
    const time = value['time'];
    if (typeof time !== 'number' || !Number.isFinite(time)) return null;
    const source = value['source'] === 'room' ? 'room' : 'level';
    const text = (field: unknown) => (typeof field === 'string' && field !== '' ? field : null);
    const count = value['objectCount'];
    const keepUntil = value['keepUntil'];
    return {
      time,
      source,
      path: text(value['path']),
      title: text(value['title']),
      room: source === 'room' ? (text(value['room']) ?? '') : null,
      objectCount: typeof count === 'number' && count >= 0 ? Math.floor(count) : 0,
      keepUntil: typeof keepUntil === 'number' && Number.isFinite(keepUntil) ? keepUntil : null,
    };
  } catch {
    return null;
  }
}

/**
 * Reads the details of a save from its state file, for a save whose details
 * file is missing: a level state or a room state.
 *
 * @param text State file text.
 * @returns Details, or null when the state cannot be read.
 */
export function projectHistoryInfoFromState(text: string): ProjectHistoryInfo | null {
  try {
    const value = JSON.parse(text) as Record<string, unknown> | null;
    const time = value?.['savedAt'];
    if (value === null || typeof time !== 'number' || !Number.isFinite(time)) return null;
    const count = value['objectCount'];
    const objectCount = typeof count === 'number' && count >= 0 ? Math.floor(count) : 0;
    if (value['format'] === PROJECT_AUTOSAVE_FORMAT) {
      const path = typeof value['sourcePath'] === 'string' && value['sourcePath'] !== '' ? value['sourcePath'] : null;
      return {
        time,
        source: 'level',
        path,
        title: projectHistoryTitle(path),
        room: null,
        objectCount,
        keepUntil: null,
      };
    }
    if (typeof value['room'] !== 'string' || !Array.isArray(value['states'])) return null;
    return { time, source: 'room', path: null, title: null, room: value['room'], objectCount, keepUntil: null };
  } catch {
    return null;
  }
}
