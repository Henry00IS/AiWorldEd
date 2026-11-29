import { projectHistoryEntryParse, type ProjectHistoryEntry } from './project_history_entry.js';
import {
  projectHistoryInfoName,
  projectHistoryInfoText,
  projectHistoryStateName,
  projectHistoryStateSuffix,
} from './project_history_files.js';
import type { ProjectHistoryFolder } from './project_history_folder.js';

/** File name of the index older versions kept every save in. */
export const PROJECT_HISTORY_INDEX_FILE = 'index.json';

/** Format marker of that index. */
export const PROJECT_HISTORY_INDEX_FORMAT = 'aiworlded-level-history';

/**
 * Parses the index of older versions.
 *
 * @param text File contents.
 * @returns Valid saves; an unknown file reads as empty.
 */
export function projectHistoryIndexParse(text: string): ProjectHistoryEntry[] {
  try {
    const value = JSON.parse(text) as { format?: unknown; entries?: unknown } | null;
    if (value?.format !== PROJECT_HISTORY_INDEX_FORMAT || !Array.isArray(value.entries)) return [];
    return value.entries.flatMap((item: unknown) => projectHistoryEntryParse(item) ?? []);
  } catch {
    return [];
  }
}

/**
 * Turns the index of an older version into files of the saves themselves, then
 * deletes it: each listed save whose state file exists gets its details file,
 * and its state file is renamed after its kind ("-a" for an autosave, "-p" when
 * starred; a snapshot keeps its name). Saves the index lists without files are
 * dropped. Safe to run again or from two editors at once: a file that is
 * already gone is skipped.
 *
 * @param folder History folder.
 */
export async function projectHistoryMigrate(folder: ProjectHistoryFolder): Promise<void> {
  const file = await folder.read(PROJECT_HISTORY_INDEX_FILE);
  if (file === null) return;
  const entries = projectHistoryIndexParse(await file.text());
  const listed = new Map<string, Set<string>>();
  for (const entry of entries) {
    let names = listed.get(entry.day);
    if (names === undefined) {
      names = new Set((await folder.list(entry.day)).map((item) => item.name));
      listed.set(entry.day, names);
    }
    const old = projectHistoryStateName(entry.id, '');
    const target = projectHistoryStateName(entry.id, projectHistoryStateSuffix(entry));
    if (!names.has(old) && !names.has(target)) continue;
    await folder.write(`${entry.day}/${projectHistoryInfoName(entry.id)}`, projectHistoryInfoText(entry));
    if (target === old || !names.has(old)) continue;
    const state = await folder.read(`${entry.day}/${old}`);
    if (state === null) continue;
    await folder.write(`${entry.day}/${target}`, state);
    await folder.remove(`${entry.day}/${old}`);
  }
  await folder.remove(PROJECT_HISTORY_INDEX_FILE);
}
