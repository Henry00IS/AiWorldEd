import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { StreamCollaborationIncoming } from '@/collaboration/net/stream_collaboration_receiver.js';
import { SOCKET_COLLABORATION_LIMITS_DEFAULT } from '@/collaboration/net/socket_collaboration_types.js';
import type { StreamCollaborationSender } from '@/collaboration/net/stream_collaboration_sender.js';
import { TexturesCollaborationSession } from '@/collaboration/session/session_collaboration_textures.js';
import type { SessionCollaborationTransport } from '@/collaboration/session/session_collaboration_types.js';
import { TEXTURES_COLLABORATION_INDEX_NAME } from '@/collaboration/session/index_collaboration_textures.js';
import {
  TEXTURES_COLLABORATION_REVISION_NAME,
  texturesCollaborationRevisionEncode,
  texturesCollaborationRevisionParse,
} from '@/collaboration/session/revision_collaboration_textures.js';
import {
  TEXTURES_COLLABORATION_CANCEL_PREFIX,
  TEXTURES_COLLABORATION_ON_DEMAND_SETTING,
  TEXTURES_COLLABORATION_THUMBNAIL_PREFIX,
  texturesCollaborationThumbnailDecode,
} from '@/collaboration/session/demand_collaboration_textures.js';
import { createTextureBrowserEntry } from '@/texture/library/texture_browser_entry.js';
import { TextureLibrary } from '@/texture/library/texture_library.js';
import { ManagerImage } from '@/texture/image_manager/manager_image.js';
import { setImageManagerForTests } from '@/texture/image_manager/image_manager_shared.js';
import { pngHeaderCreate } from './texture_collaboration_fixture.js';

/** Member or owner session over a real library and recording fakes. */
function harness() {
  const sent: Record<string, unknown>[] = [];
  const started: { to: number; name: string; bytes: Uint8Array; mime: string | undefined }[] = [];
  const library = new TextureLibrary();
  const transport = {
    limits: SOCKET_COLLABORATION_LIMITS_DEFAULT,
    send: (message: object) => sent.push(message as Record<string, unknown>),
  } as unknown as SessionCollaborationTransport;
  const aborted: string[] = [];
  const sender = {
    activeCountFor: () => 0,
    activeCount: () => 0,
    start: (to: number, _kind: string, bytes: Uint8Array, name: string, mime?: string) =>
      started.push({ to, name, bytes, mime }),
    abortWhere: (select: (info: { to: number; name: string }) => boolean) => {
      const hit = started.filter((item) => select({ to: item.to, name: item.name }));
      hit.forEach((item) => aborted.push(item.name));
      return hit.length;
    },
  } as unknown as StreamCollaborationSender;
  const session = new TexturesCollaborationSession(transport, sender, () => library);
  return { session, sent, started, aborted, library };
}

/**
 * Builds a completed asset stream.
 *
 * @param name Asset name.
 * @param bytes Bytes.
 * @returns Stream.
 */
function incoming(name: string, bytes: Uint8Array): StreamCollaborationIncoming {
  return {
    stream: 1,
    kind: 'asset',
    size: bytes.byteLength,
    name,
    mime: '',
    bytes,
    received: bytes.byteLength,
    parts: [],
  };
}

/**
 * Encodes an index of a newer (on-demand) or older owner.
 *
 * @param generation Generation.
 * @param ids Offered ids.
 * @param onDemand Whether the owner announces on-demand textures.
 * @returns Stream.
 */
function index(generation: number, ids: string[], onDemand: boolean): StreamCollaborationIncoming {
  const extras = onDemand ? { capabilities: ['thumb'], sizes: new Map(ids.map((id) => [id, 1234])) } : null;
  return incoming(
    TEXTURES_COLLABORATION_INDEX_NAME,
    texturesCollaborationRevisionEncode(generation, ids, new Map(), extras),
  );
}

/** States referencing a texture. */
function states(textureId: string): Parameters<TexturesCollaborationSession['ensure']>[0] {
  return [{ data: { textureId } }] as unknown as Parameters<TexturesCollaborationSession['ensure']>[0];
}

/** Lets promise callbacks run. */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

beforeAll(() => {
  let next = 0;
  Object.assign(URL, { createObjectURL: () => `blob:ondemand/${next++}`, revokeObjectURL: () => undefined });
});
afterEach(() => {
  setImageManagerForTests(null);
  localStorage.removeItem(TEXTURES_COLLABORATION_ON_DEMAND_SETTING);
});

describe('on-demand textures, member', () => {
  it('lists every offered texture at once and downloads nothing on join', async () => {
    const h = harness();
    h.session.received(index(1, ['a.png', 'b.png', 'walls/c.png'], true));
    await h.session.ensure(states('a.png'));
    h.session.prefetchStart();
    expect(h.sent).toEqual([]);
    const listed = h.library.getEntries().filter((entry) => entry.remote !== undefined);
    expect(listed.map((entry) => [entry.id, entry.byteSize])).toEqual([
      ['a.png', 1234],
      ['b.png', 1234],
      ['walls/c.png', 1234],
    ]);
  });

  it('fetches a thumbnail, then the full file, only when the image manager needs them', async () => {
    const h = harness();
    h.session.received(index(1, ['a.png'], true));
    const entry = h.library.getEntryById('a.png')!;
    const thumbnail = entry.remote!.thumbnail(new AbortController().signal);
    const full = entry.remote!.full(new AbortController().signal);
    expect(h.sent.map((message) => message['name'])).toEqual([
      `${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}a.png`,
      'a.png',
    ]);
    h.session.received(incoming('a.png', pngHeaderCreate(8, 4)));
    expect((await full)?.type).toBe('image/png');
    h.session.settle(`${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}a.png`);
    expect(await thumbnail).toBeNull();
    expect(entry.remote!.fetchedBytes()).toBe(33);
    expect(h.session.demandStats()).toMatchObject({ fulls: 1, failures: 1 });
  });

  it('falls back to downloading the library from an older owner', async () => {
    const h = harness();
    h.session.received(index(1, ['a.png', 'b.png'], false));
    void h.session.ensure(states('a.png'));
    expect(h.sent.map((message) => message['name'])).toEqual(['a.png']);
    h.session.received(incoming('a.png', pngHeaderCreate(4, 4)));
    await flush();
    h.session.prefetchStart();
    expect(h.sent.map((message) => message['name'])).toEqual(['a.png', 'b.png']);
    expect(h.library.getEntries().some((entry) => entry.remote !== undefined)).toBe(false);
  });

  it('falls back when on-demand textures are turned off locally', () => {
    localStorage.setItem(TEXTURES_COLLABORATION_ON_DEMAND_SETTING, '0');
    const h = harness();
    h.session.received(index(1, ['a.png'], true));
    h.session.prefetchStart();
    expect(h.sent.map((message) => message['name'])).toEqual(['a.png']);
  });

  it('drops revised textures and lists their new content again', async () => {
    const h = harness();
    h.session.received(index(1, ['a.png', 'b.png'], true));
    const before = h.library.getEntryById('a.png')!;
    const stale = before.remote!.full(new AbortController().signal);
    h.session.received(
      incoming(TEXTURES_COLLABORATION_REVISION_NAME, texturesCollaborationRevisionEncode(1, ['a.png'])),
    );
    expect(await stale).toBeNull();
    const after = h.library.getEntryById('a.png')!;
    expect(after).not.toBe(before);
    expect(after.remote).toBeDefined();
    // The old content still on its way is ignored; the new one is fetched.
    h.session.received(incoming('a.png', pngHeaderCreate(4, 4)));
    const fresh = after.remote!.full(new AbortController().signal);
    h.session.received(incoming('a.png', pngHeaderCreate(16, 16)));
    expect((await fresh)?.size).toBe(33);
    expect(h.library.getEntryById('b.png')).not.toBeNull();
  });

  it('fails every fetch when the owner leaves and asks again after reconnecting', async () => {
    const h = harness();
    h.session.received(index(1, ['a.png'], true));
    const entry = h.library.getEntryById('a.png')!;
    const pending = entry.remote!.full(new AbortController().signal);
    h.session.clear();
    expect(await pending).toBeNull();
    h.session.received(index(1, ['a.png'], true));
    expect(h.library.getEntryById('a.png')).toBe(entry);
    void entry.remote!.full(new AbortController().signal);
    expect(h.sent.filter((message) => message['name'] === 'a.png').length).toBe(2);
  });
});

describe('on-demand textures, owner', () => {
  it('announces the capability and file sizes in its index', () => {
    const h = harness();
    h.library.replaceAll('root', [createTextureBrowserEntry(new File([new Uint8Array(77)], 'a.png'), 'a.png')]);
    h.session.memberJoined(5);
    const notice = texturesCollaborationRevisionParse(h.started[0]!.bytes, 0)!;
    expect([...notice.capabilities]).toEqual(['thumb']);
    expect(notice.sizes.get('a.png')).toBe(77);
  });

  it('serves the thumbnail its image manager made, queued ahead of whole files', async () => {
    const thumbnailMake = vi.fn(() =>
      Promise.resolve({
        blob: new Blob([new Uint8Array(pngHeaderCreate(256, 128))], { type: 'image/png' }),
        width: 256,
        height: 128,
        sourceWidth: 2048,
        sourceHeight: 1024,
      }),
    );
    setImageManagerForTests(new ManagerImage({ thumbnailMake }));
    const h = harness();
    h.library.replaceAll('root', [
      createTextureBrowserEntry(new File([new Uint8Array(pngHeaderCreate(2048, 1024))], 'a.png'), 'a.png'),
    ]);
    h.session.serveQueue(5, `${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}a.png`);
    await vi.waitFor(() => expect(h.started.length).toBe(1));
    const served = h.started[0]!;
    expect(served.name).toBe(`${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}a.png`);
    expect(served.mime).toBe('image/png');
    expect(texturesCollaborationThumbnailDecode(served.bytes)).toMatchObject({
      width: 256,
      height: 128,
      sourceWidth: 2048,
      sourceHeight: 1024,
    });
    h.session.serveQueue(5, `${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}a.png`);
    await vi.waitFor(() => expect(h.started.length).toBe(2));
    expect(thumbnailMake).toHaveBeenCalledTimes(1);
  });

  it('withdraws a cancelled request and reports thumbnails it cannot make as missing', async () => {
    const h = harness();
    h.session.serveQueue(5, `${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}gone.png`);
    expect(h.sent).toEqual([{ t: 'asset.missing', to: 5, name: `${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}gone.png` }]);
    h.started.push({ to: 5, name: 'big.png', bytes: new Uint8Array(1), mime: undefined });
    h.session.serveQueue(5, `${TEXTURES_COLLABORATION_CANCEL_PREFIX}big.png`);
    expect(h.aborted).toEqual(['big.png']);
  });
});
