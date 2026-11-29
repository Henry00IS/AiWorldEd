import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  harnessCollaborationRelayUp,
  harnessCollaborationUntil,
  type HarnessCollaborationEditor,
} from './harness_collaboration_editor.js';
import { harnessRelayClient, harnessRelayClose, harnessRelayRoomBuilt } from './harness_collaboration_relay.js';
import { pngHeaderCreate } from '../session/texture_collaboration_fixture.js';
import { createTextureBrowserEntry } from '@/texture/library/texture_browser_entry.js';
import { writeContentMeshTextureId } from '@/texture/uv/content_mesh_texture.js';
import { textureBlobResolve } from '@/texture/library/texture_remote_bytes.js';
import { TEXTURES_COLLABORATION_ON_DEMAND_SETTING } from '@/collaboration/session/demand_collaboration_textures.js';

/** Textures in the owner's library. */
const JOIN_BYTES_TEXTURES = 24;
/** Bytes of each texture. */
const JOIN_BYTES_TEXTURE_SIZE = 256 * 1024;

let relayUp = false;

beforeAll(async () => {
  relayUp = await harnessCollaborationRelayUp();
  if (typeof URL.createObjectURL !== 'function') Object.assign(URL, { createObjectURL: () => 'blob:test' });
  if (typeof URL.revokeObjectURL !== 'function') Object.assign(URL, { revokeObjectURL: () => undefined });
});

afterEach(() => {
  globalThis.localStorage?.removeItem(TEXTURES_COLLABORATION_ON_DEMAND_SETTING);
  harnessRelayClose();
});

/**
 * Builds PNG-headed texture bytes whose last byte marks the content.
 *
 * @param mark Content marker.
 * @returns Bytes.
 */
function png(mark: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(JOIN_BYTES_TEXTURE_SIZE);
  bytes.set(pngHeaderCreate(8, 8));
  for (let index = 40; index < bytes.length; index++) bytes[index] = (index * 31 + mark * 7) & 255;
  bytes[bytes.length - 1] = mark;
  return bytes;
}

/**
 * Counts the bytes a client's socket receives from its first message.
 *
 * @param client Client whose socket was just created.
 * @returns Reads the bytes so far.
 */
async function bytesCounted(client: HarnessCollaborationEditor): Promise<() => number> {
  let bytes = 0;
  await harnessCollaborationUntil(() => client.socket !== null, 2000, 'socket');
  client.socket!.on('message', (data: Buffer | ArrayBuffer | Buffer[]) => {
    bytes += Array.isArray(data) ? data.reduce((sum, part) => sum + part.length, 0) : data.byteLength;
  });
  return () => bytes;
}

/**
 * Waits until a counter stops changing for a while.
 *
 * @param read Counter.
 * @param quietMs How long it must stay the same.
 * @returns Its value then.
 */
async function bytesSettled(read: () => number, quietMs: number = 1000): Promise<number> {
  let last = read();
  let since = Date.now();
  const started = Date.now();
  while (Date.now() - started < 30_000) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (read() !== last) {
      last = read();
      since = Date.now();
    } else if (Date.now() - since >= quietMs) break;
  }
  return last;
}

/**
 * Opens a room whose owner has a library of large textures, two used by boxes,
 * and joins it with a member that counts what it receives.
 *
 * @param name Room name.
 * @returns Member, texture ids and the member's received bytes after joining.
 */
async function libraryJoin(
  name: string,
): Promise<{ member: HarnessCollaborationEditor; ids: string[]; received: () => number; joinBytes: number }> {
  const ids = Array.from({ length: JOIN_BYTES_TEXTURES }, (_, index) => `textures/t${index}.png`);
  const { room } = await harnessRelayRoomBuilt(name, (owner) => {
    const entries = ids.map((id, index) =>
      createTextureBrowserEntry(new File([png(index + 1)], id.slice('textures/'.length), { type: 'image/png' }), id),
    );
    owner.textures.replaceAll('library', entries);
    writeContentMeshTextureId(owner.boxAdd('A'), ids[0]!);
    writeContentMeshTextureId(owner.boxAdd('B'), ids[1]!);
  });
  const member = harnessRelayClient('Bob');
  const joined = member.runtime.join(room, '');
  const received = await bytesCounted(member);
  await joined;
  await harnessCollaborationUntil(() => member.runtime.state === 'room', 5000, 'synced');
  await harnessCollaborationUntil(() => ids.every((id) => member.textures.getEntryById(id) !== null), 20_000, 'listed');
  return { member, ids, received, joinBytes: await bytesSettled(received) };
}

describe.sequential('bytes a member receives when joining a room with a texture library', () => {
  it('lists the library without its files, and fetches a texture only when its bytes are needed', async ({ skip }) => {
    if (!relayUp) skip();
    const { member, ids, received, joinBytes } = await libraryJoin('Join bytes on demand');
    const library = JOIN_BYTES_TEXTURES * JOIN_BYTES_TEXTURE_SIZE;
    expect(joinBytes).toBeLessThan(library * 0.02);
    expect(ids.every((id) => member.textures.getEntryById(id)!.sourceFile.size === 0)).toBe(true);
    const blob = await textureBlobResolve(member.textures.getEntryById(ids[5]!)!.sourceFile);
    expect(blob.size).toBe(JOIN_BYTES_TEXTURE_SIZE);
    const fetched = (await bytesSettled(received, 500)) - joinBytes;
    expect(fetched).toBeGreaterThanOrEqual(JOIN_BYTES_TEXTURE_SIZE);
    expect(fetched).toBeLessThan(JOIN_BYTES_TEXTURE_SIZE * 1.1);
  }, 60_000);

  it('still copies the whole library with on-demand textures switched off, as before', async ({ skip }) => {
    if (!relayUp) skip();
    globalThis.localStorage?.setItem(TEXTURES_COLLABORATION_ON_DEMAND_SETTING, '0');
    const { member, ids, joinBytes } = await libraryJoin('Join bytes prefetch');
    await harnessCollaborationUntil(
      () => ids.every((id) => member.textures.getEntryById(id)!.sourceFile.size === JOIN_BYTES_TEXTURE_SIZE),
      20_000,
      'copied',
    );
    expect(joinBytes).toBeGreaterThanOrEqual(JOIN_BYTES_TEXTURES * JOIN_BYTES_TEXTURE_SIZE);
  }, 60_000);
});
