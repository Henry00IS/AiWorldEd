import { describe, expect, it, vi } from 'vitest';
import { PROJECT_AUTOSAVE_FORMAT } from '@/project/autosave/project_autosave_files.js';
import { PROJECT_HISTORY_RECENT_MS } from '@/project/history/core/project_history_entry.js';
import { ProjectHistoryFolderMemory } from '@/project/history/core/project_history_folder.js';
import { PROJECT_HISTORY_INDEX_FILE } from '@/project/history/core/project_history_migration.js';
import {
  ProjectHistoryStore,
  projectHistoryInfoFile,
  projectHistoryStateFile,
  projectHistoryThumbnailFile,
  type ProjectHistoryRecord,
} from '@/project/history/core/project_history_store.js';

const DAY = 86_400_000;
const START = new Date(2026, 10, 1, 9, 0).getTime();

/**
 * Builds a level save.
 *
 * @param time Save time.
 * @param fields Fields to set.
 * @returns Record.
 */
function record(time: number, fields: Partial<ProjectHistoryRecord> = {}): ProjectHistoryRecord {
  return {
    kind: 'snapshot',
    source: 'level',
    time,
    path: 'maps/keep.aiworld',
    title: 'keep',
    room: null,
    objectCount: 2,
    state: `{"time":${time}}`,
    shot: { blob: new Blob(['webp']) },
    ...fields,
  };
}

/**
 * Lists the file names of a day folder.
 *
 * @param folder History folder.
 * @param day Day key.
 * @returns Sorted names.
 */
async function names(folder: ProjectHistoryFolderMemory, day: string): Promise<string[]> {
  return (await folder.list(day)).map((item) => item.name).sort();
}

describe('project history store', () => {
  it('writes each save into the folder of its day, named after its kind, and reads it back', async () => {
    const folder = new ProjectHistoryFolderMemory();
    const store = new ProjectHistoryStore(folder);
    const snapshot = await store.add(record(START));
    const autosave = await store.add(record(START + 1000, { kind: 'autosave' }));
    expect(projectHistoryStateFile(snapshot)).toBe(`2026-11-01/${snapshot.id}.json`);
    expect(projectHistoryStateFile(autosave)).toBe(`2026-11-01/${autosave.id}-a.json`);
    expect(await (await store.stateRead(snapshot))?.text()).toBe(`{"time":${START}}`);
    expect(await (await store.thumbnailRead(snapshot))?.text()).toBe('webp');
    expect(await new ProjectHistoryStore(folder).entries()).toEqual([autosave, snapshot]);
    expect(await folder.list('')).toEqual([{ name: '2026-11-01', kind: 'directory' }]);
  });

  it('deletes the files of dropped saves and an emptied day folder', async () => {
    const folder = new ProjectHistoryFolderMemory();
    const store = new ProjectHistoryStore(folder);
    const old = await store.add(record(START));
    const kept = await store.add(record(START + 20 * DAY));
    expect((await store.entries()).map((entry) => entry.id)).toEqual([kept.id]);
    expect(await folder.read(projectHistoryStateFile(old))).toBeNull();
    expect(await folder.read(projectHistoryThumbnailFile(old))).toBeNull();
    expect(await folder.read(projectHistoryInfoFile(old))).toBeNull();
    expect((await folder.list('')).map((item) => item.name)).toEqual(['2026-11-21']);
  });

  it('stars by renaming to -p, keeps the star past the retention, and unstars to a plain snapshot', async () => {
    const folder = new ProjectHistoryFolderMemory();
    const store = new ProjectHistoryStore(folder);
    const autosave = await store.add(record(START, { kind: 'autosave' }));
    const starred = await store.star(autosave, true);
    expect(starred).toMatchObject({ kind: 'snapshot', starred: true });
    expect(await names(folder, '2026-11-01')).toEqual([
      `${autosave.id}-p.json`,
      `${autosave.id}.info.json`,
      `${autosave.id}.webp`,
    ]);
    for (let index = 1; index <= 6; index++) await store.add(record(START + index * 60_000, { kind: 'autosave' }));
    await store.add(record(START + 400 * DAY, { path: 'maps/other.aiworld' }));
    const reread = await new ProjectHistoryStore(folder).entries();
    const day = reread.filter((entry) => entry.day === '2026-11-01');
    expect(day.filter((entry) => entry.kind === 'snapshot').map((entry) => entry.id)).toEqual([autosave.id]);
    expect(day.filter((entry) => entry.kind === 'autosave')).toHaveLength(4);
    expect(await (await store.stateRead(starred!))?.text()).toBe(`{"time":${START}}`);
    const unstarred = await store.star(autosave, false);
    expect(unstarred).toMatchObject({ kind: 'snapshot', starred: false });
    expect(await folder.read(`2026-11-01/${autosave.id}.json`)).not.toBeNull();
    expect(await folder.read(`2026-11-01/${autosave.id}-p.json`)).toBeNull();
  });

  it('removes a save and its files, and a save that is gone again is no error', async () => {
    const folder = new ProjectHistoryFolderMemory();
    const store = new ProjectHistoryStore(folder);
    const entry = await store.add(record(START));
    expect(await store.remove(entry)).toBe(true);
    expect(await store.entries()).toEqual([]);
    expect(await folder.list('')).toEqual([]);
    expect(await store.remove(entry)).toBe(false);
    expect(await store.star(entry, true)).toBeNull();
  });

  it('tells its listeners after every change has been written, until they stop listening', async () => {
    const store = new ProjectHistoryStore(new ProjectHistoryFolderMemory());
    const seen: number[] = [];
    const listener = vi.fn(async () => seen.push((await store.entries()).length));
    const stop = store.listen(listener);
    const entry = await store.add(record(START));
    await store.star(entry, true);
    await store.add(record(START + 20 * DAY, { path: 'maps/other.aiworld' }));
    await store.remove(entry);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(4));
    expect(seen[0]).toBe(1);
    stop();
    await store.add(record(START + 21 * DAY));
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it('lists two editors on one folder without ghost saves or lost saves', async () => {
    const folder = new ProjectHistoryFolderMemory();
    const night = new ProjectHistoryStore(folder);
    let time = new Date(2026, 10, 28, 23, 58).getTime();
    for (let index = 0; index < 8; index++) await night.add(record((time += 15_000), { kind: 'autosave' }));
    const morning = new ProjectHistoryStore(folder);
    time = new Date(2026, 10, 29, 10, 0).getTime();
    const kept = [];
    for (let index = 0; index < 4; index++)
      kept.push(await morning.add(record((time += 15_000), { kind: 'autosave' })));
    const late = await night.add(record(time + 60_000));
    const listed = await new ProjectHistoryStore(folder).entries();
    expect(listed.map((entry) => entry.id)).toEqual([late.id, ...kept.map((entry) => entry.id).reverse()]);
    for (const entry of listed) {
      expect(await night.stateRead(entry)).not.toBeNull();
      expect(await night.thumbnailRead(entry)).not.toBeNull();
    }
    expect((await night.entries()).map((entry) => entry.id)).toEqual(listed.map((entry) => entry.id));
  });

  it('keeps a starred save and its day past the retention, and empties a day without one', async () => {
    const clock = { now: START };
    const folder = new ProjectHistoryFolderMemory();
    const store = new ProjectHistoryStore(folder, () => clock.now);
    const starred = await store.add(record(START));
    await store.star(starred, true);
    const snapshot = await store.add(record(START + 1000));
    const autosave = await store.add(record(START + 2000, { kind: 'autosave', path: 'maps/a.aiworld' }));
    const plain = await store.add(record(START + DAY));
    const plainAutosave = await store.add(record(START + DAY + 1000, { kind: 'autosave', path: 'maps/b.aiworld' }));
    await folder.write('2026-11-02/20261102-120000-000.webp', 'orphan');
    expect((await store.entries()).length).toBe(5);
    clock.now = START + 30 * DAY;
    await store.add(record(START + 30 * DAY, { path: 'maps/other.aiworld' }));
    const left = await store.entries();
    expect(left.map((entry) => entry.id)).not.toContain(snapshot.id);
    expect(left.map((entry) => entry.id)).not.toContain(plain.id);
    expect(left.map((entry) => entry.id)).not.toContain(plainAutosave.id);
    expect(left.find((entry) => entry.id === starred.id)).toMatchObject({ starred: true });
    expect(left.find((entry) => entry.id === autosave.id)).toMatchObject({ kind: 'autosave' });
    expect((await folder.list('')).map((item) => item.name).sort()).toEqual(['2026-11-01', '2026-12-01']);
    await store.star(starred, false);
    clock.now = START + 31 * DAY;
    await store.add(record(START + 31 * DAY, { path: 'maps/other.aiworld' }));
    expect((await folder.list('')).map((item) => item.name)).toEqual(['2026-12-01', '2026-12-02']);
  });

  it('keeps an unstarred snapshot and its day until the time in its details, 10 minutes after the unstar', async () => {
    const clock = { now: START };
    const folder = new ProjectHistoryFolderMemory();
    const store = new ProjectHistoryStore(folder, () => clock.now);
    const old = await store.add(record(START));
    await store.star(old, true);
    clock.now = START + 30 * DAY;
    await store.star(old, false);
    const info = JSON.parse((await (await folder.read(`2026-11-01/${old.id}.info.json`))?.text()) ?? '{}');
    expect(info.keepUntil).toBe(clock.now + PROJECT_HISTORY_RECENT_MS);
    expect(await names(folder, '2026-11-01')).toEqual([`${old.id}.info.json`, `${old.id}.json`, `${old.id}.webp`]);
    clock.now += PROJECT_HISTORY_RECENT_MS - 1000;
    await store.add(record(clock.now, { path: 'maps/other.aiworld' }));
    expect((await store.entries()).map((entry) => entry.id)).toContain(old.id);
    expect((await folder.list('')).map((item) => item.name)).toContain('2026-11-01');
    clock.now += 2000;
    await store.add(record(clock.now, { path: 'maps/other.aiworld' }));
    expect((await store.entries()).map((entry) => entry.id)).not.toContain(old.id);
    expect((await folder.list('')).map((item) => item.name)).not.toContain('2026-11-01');
  });

  it('keeps a snapshot another editor just unstarred, even when this editor listed it before', async () => {
    const clock = { now: START };
    const folder = new ProjectHistoryFolderMemory();
    const store = new ProjectHistoryStore(folder, () => clock.now);
    const old = await store.add(record(START));
    await store.star(old, true);
    clock.now = START + 30 * DAY;
    expect((await store.entries()).map((entry) => entry.id)).toEqual([old.id]);
    await new ProjectHistoryStore(folder, () => clock.now).star(old, false);
    await store.add(record(clock.now + 60_000, { path: 'maps/other.aiworld' }));
    expect((await store.entries()).map((entry) => entry.id)).toContain(old.id);
  });

  it('writes the state file first, then the details and the picture, and deletes them in that order', async () => {
    const folder = new ProjectHistoryFolderMemory();
    const order: string[] = [];
    const write = folder.write.bind(folder);
    const remove = folder.remove.bind(folder);
    folder.write = async (name, data) => (order.push(`write ${name}`), write(name, data));
    folder.remove = async (name) => (order.push(`remove ${name}`), remove(name));
    const store = new ProjectHistoryStore(folder);
    const entry = await store.add(record(START, { kind: 'autosave' }));
    expect(order).toEqual([
      `write 2026-11-01/${entry.id}-a.json`,
      `write 2026-11-01/${entry.id}.info.json`,
      `write 2026-11-01/${entry.id}.webp`,
    ]);
    order.length = 0;
    await store.remove(entry);
    expect(order.slice(0, 3)).toEqual([
      `remove 2026-11-01/${entry.id}-a.json`,
      `remove 2026-11-01/${entry.id}.info.json`,
      `remove 2026-11-01/${entry.id}.webp`,
    ]);
  });

  it('deletes details files and pictures that have no state file, but not while their save may be on its way', async () => {
    const folder = new ProjectHistoryFolderMemory();
    const store = new ProjectHistoryStore(folder);
    const kept = await store.add(record(START, { kind: 'autosave' }));
    await store.star(kept, true);
    await folder.write('2026-11-01/20261101-080000-000.info.json', '{}');
    await folder.write('2026-11-01/20261101-080000-000.webp', 'webp');
    const now = new Date(2026, 10, 1, 9, 30).getTime();
    await folder.write('2026-11-01/20261101-092500-000.info.json', '{}');
    await folder.write('2026-11-01/20261101-092500-000.webp', 'webp');
    await store.add(record(now));
    const left = await names(folder, '2026-11-01');
    expect(left).not.toContain('20261101-080000-000.info.json');
    expect(left).not.toContain('20261101-080000-000.webp');
    expect(left).toContain('20261101-092500-000.info.json');
    expect(left).toContain('20261101-092500-000.webp');
    expect(left).toContain(`${kept.id}-p.json`);
    expect(left).toContain(`${kept.id}.info.json`);
    expect(left).toContain(`${kept.id}.webp`);
    await store.add(record(now + PROJECT_HISTORY_RECENT_MS));
    expect(await names(folder, '2026-11-01')).not.toContain('20261101-092500-000.webp');
    expect(await names(folder, '2026-11-01')).not.toContain('20261101-092500-000.info.json');
  });

  it('converts the index of an older version once, keeping kinds and stars', async () => {
    const folder = new ProjectHistoryFolderMemory();
    const base = { day: '2026-11-01', time: START, source: 'level', path: 'maps/keep.aiworld', title: 'Keep' };
    const index = {
      format: 'aiworlded-level-history',
      version: 1,
      entries: [
        { ...base, id: '20261101-090000-000', kind: 'autosave', starred: false, objectCount: 3, thumbnail: true },
        { ...base, id: '20261101-090100-000', kind: 'snapshot', starred: false, objectCount: 4, thumbnail: false },
        { ...base, id: '20261101-090200-000', kind: 'snapshot', starred: true, objectCount: 5, thumbnail: false },
        { ...base, id: '20261101-090300-000', kind: 'autosave', starred: false, objectCount: 6, thumbnail: false },
      ],
    };
    await folder.write(PROJECT_HISTORY_INDEX_FILE, JSON.stringify(index));
    for (const id of ['20261101-090000-000', '20261101-090100-000', '20261101-090200-000'])
      await folder.write(`2026-11-01/${id}.json`, `{"id":"${id}"}`);
    await folder.write('2026-11-01/20261101-090000-000.webp', 'webp');
    const document = {
      format: PROJECT_AUTOSAVE_FORMAT,
      savedAt: START + 9000,
      sourcePath: 'maps/lost.aiworld',
      objectCount: 7,
    };
    await folder.write('2026-11-01/20261101-091000-000.json', JSON.stringify(document));
    const store = new ProjectHistoryStore(folder);
    const entries = await store.entries();
    expect(await folder.read(PROJECT_HISTORY_INDEX_FILE)).toBeNull();
    expect(await names(folder, '2026-11-01')).toEqual([
      '20261101-090000-000-a.json',
      '20261101-090000-000.info.json',
      '20261101-090000-000.webp',
      '20261101-090100-000.info.json',
      '20261101-090100-000.json',
      '20261101-090200-000-p.json',
      '20261101-090200-000.info.json',
      '20261101-091000-000.json',
    ]);
    expect(
      entries.map((entry) => [entry.id, entry.kind, entry.starred, entry.title, entry.objectCount, entry.thumbnail]),
    ).toEqual([
      ['20261101-091000-000', 'snapshot', false, 'lost', 7, false],
      ['20261101-090200-000', 'snapshot', true, 'Keep', 5, false],
      ['20261101-090100-000', 'snapshot', false, 'Keep', 4, false],
      ['20261101-090000-000', 'autosave', false, 'Keep', 3, true],
    ]);
    expect(await (await store.stateRead(entries[3]!))?.text()).toBe('{"id":"20261101-090000-000"}');
    expect(await new ProjectHistoryStore(folder).entries()).toEqual(entries);
  });

  it('streams the saves day by day, newest first, and skips saves it cannot read', async () => {
    const folder = new ProjectHistoryFolderMemory();
    const store = new ProjectHistoryStore(folder);
    const first = await store.add(record(START));
    const second = await store.add(record(START + DAY));
    const third = await store.add(record(START + 2 * DAY));
    const fourth = await store.add(record(START + 2 * DAY + 1000, { kind: 'autosave' }));
    await folder.write('2026-11-02/20261102-120000-000.json', 'not json');
    const seen: string[][] = [];
    const entries = await new ProjectHistoryStore(folder).entries((list) => seen.push(list.map((entry) => entry.id)));
    expect(seen).toEqual([
      [fourth.id, third.id],
      [fourth.id, third.id, second.id],
      [fourth.id, third.id, second.id, first.id],
    ]);
    expect(entries.map((entry) => entry.id)).toEqual(seen[2]);
  });

  it('reads a save another editor renamed since it was listed', async () => {
    const folder = new ProjectHistoryFolderMemory();
    const store = new ProjectHistoryStore(folder);
    const entry = await store.add(record(START, { kind: 'autosave' }));
    await new ProjectHistoryStore(folder).star(entry, true);
    expect(await (await store.stateRead(entry))?.text()).toBe(`{"time":${START}}`);
  });

  it('names each save after the same local day as its folder when a session runs past midnight', async () => {
    const zone = process.env['TZ'];
    process.env['TZ'] = 'Europe/Berlin';
    try {
      const store = new ProjectHistoryStore(new ProjectHistoryFolderMemory());
      const beforeMidnight = new Date(2026, 10, 14, 23, 59, 50).getTime();
      const afterMidnight = new Date(2026, 10, 15, 0, 0, 20).getTime();
      const late = await store.add(record(beforeMidnight, { kind: 'autosave' }));
      const early = await store.add(record(afterMidnight, { kind: 'autosave' }));
      expect(projectHistoryStateFile(late)).toBe('2026-11-14/20261114-235950-000-a.json');
      expect(projectHistoryStateFile(early)).toBe('2026-11-15/20261115-000020-000-a.json');
      expect(projectHistoryThumbnailFile(early)).toBe('2026-11-15/20261115-000020-000.webp');
    } finally {
      if (zone === undefined) delete process.env['TZ'];
      else process.env['TZ'] = zone;
    }
  });
});
