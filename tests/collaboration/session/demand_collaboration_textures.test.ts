import { describe, expect, it } from 'vitest';
import {
  TEXTURES_COLLABORATION_CANCEL_PREFIX,
  TEXTURES_COLLABORATION_FETCH_TIMEOUT_MS,
  TEXTURES_COLLABORATION_FULL_PARALLEL,
  TEXTURES_COLLABORATION_REQUESTS_BURST,
  TEXTURES_COLLABORATION_THUMBNAIL_PREFIX,
  TEXTURES_COLLABORATION_THUMBNAILS_PARALLEL,
  TexturesCollaborationDemand,
  texturesCollaborationDemandName,
  texturesCollaborationThumbnailDecode,
  texturesCollaborationThumbnailEncode,
  type TexturesCollaborationDemandClock,
} from '@/collaboration/session/demand_collaboration_textures.js';
import { pngHeaderCreate } from './texture_collaboration_fixture.js';

/** A fetcher with a manual clock and a record of what it sent. */
interface DemandHarness {
  demand: TexturesCollaborationDemand;
  names: () => string[];
  advance: (ms: number) => void;
}

/**
 * Creates a fetcher on a fake clock.
 *
 * @returns Fetcher, sent names and a clock advance.
 */
function demandHarness(): DemandHarness {
  let now = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  let nextTimer = 1;
  const clock: TexturesCollaborationDemandClock = {
    now: () => now,
    setTimeout: (callback, ms) => {
      const id = nextTimer++;
      timers.set(id, { at: now + ms, callback });
      return id;
    },
    clearTimeout: (timer) => void timers.delete(timer as number),
  };
  const sent: string[] = [];
  const demand = new TexturesCollaborationDemand(
    (message) => sent.push(String((message as { name: string }).name)),
    clock,
  );
  const advance = (ms: number): void => {
    const end = now + ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (due === undefined) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].callback();
    }
    now = end;
  };
  return { demand, names: () => [...sent], advance };
}

describe('TexturesCollaborationDemand', () => {
  it('shares one request between callers of the same level and answers them all', async () => {
    const h = demandHarness();
    const a = h.demand.fetch('thumbnail', 'brick.png');
    const b = h.demand.fetch('thumbnail', 'brick.png');
    expect(h.names()).toEqual([`${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}brick.png`]);
    expect(h.demand.received(`${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}brick.png`, new Uint8Array([1, 2]))).toBe(true);
    expect(await a).toEqual(new Uint8Array([1, 2]));
    expect(await b).toEqual(new Uint8Array([1, 2]));
    expect(h.demand.statsGet()).toMatchObject({ thumbnails: 1, thumbnailBytes: 2, inFlight: 0 });
  });

  it('sends thumbnails before full textures and keeps a few of each in flight', () => {
    const h = demandHarness();
    for (let index = 0; index < 4; index++) void h.demand.fetch('full', `full${index}.png`);
    for (let index = 0; index < 10; index++) void h.demand.fetch('thumbnail', `thumb${index}.png`);
    const sent = h.names();
    expect(sent.filter((name) => !name.startsWith(TEXTURES_COLLABORATION_THUMBNAIL_PREFIX)).length).toBe(
      TEXTURES_COLLABORATION_FULL_PARALLEL,
    );
    expect(sent.filter((name) => name.startsWith(TEXTURES_COLLABORATION_THUMBNAIL_PREFIX)).length).toBe(
      TEXTURES_COLLABORATION_THUMBNAILS_PARALLEL,
    );
    h.demand.received('full0.png', new Uint8Array([1]));
    // A free full slot goes to the next full texture; queued thumbnails wait for thumbnail slots.
    expect(h.names().slice(sent.length)).toEqual(['full2.png']);
    h.demand.received(`${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}thumb0.png`, new Uint8Array([1]));
    expect(h.names().slice(sent.length + 1)).toEqual([`${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}thumb6.png`]);
  });

  it('sends queued thumbnails ahead of queued full textures when one slot frees', () => {
    const h = demandHarness();
    for (let index = 0; index < TEXTURES_COLLABORATION_FULL_PARALLEL + 1; index++)
      void h.demand.fetch('full', `f${index}.png`);
    const before = h.names().length;
    void h.demand.fetch('thumbnail', 'late.png');
    expect(h.names().slice(before)).toEqual([`${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}late.png`]);
  });

  it('paces requests below the relay rate', () => {
    const h = demandHarness();
    let answered = 0;
    for (let index = 0; index < 60; index++) {
      void h.demand.fetch('thumbnail', `t${index}.png`).then(() => (answered += 1));
    }
    const answerAll = (): void => h.names().forEach((name) => h.demand.received(name, new Uint8Array([1])));
    for (let round = 0; round < 10; round++) answerAll();
    expect(h.names().length).toBe(TEXTURES_COLLABORATION_REQUESTS_BURST);
    h.advance(1000);
    for (let round = 0; round < 10; round++) answerAll();
    expect(h.names().length).toBeLessThanOrEqual(TEXTURES_COLLABORATION_REQUESTS_BURST + 21);
    h.advance(5000);
    for (let round = 0; round < 20; round++) {
      answerAll();
      h.advance(200);
    }
    expect(h.names().length).toBe(60);
  });

  it('withdraws a queued request silently and a sent one with a cancel', async () => {
    const h = demandHarness();
    const sentAbort = new AbortController();
    const queuedAbort = new AbortController();
    const sent = h.demand.fetch('full', 'a.png', sentAbort.signal);
    void h.demand.fetch('full', 'b.png');
    const queued = h.demand.fetch('full', 'c.png', queuedAbort.signal);
    queuedAbort.abort();
    sentAbort.abort();
    expect(await sent).toBeNull();
    expect(await queued).toBeNull();
    expect(h.names()).toEqual(['a.png', 'b.png', `${TEXTURES_COLLABORATION_CANCEL_PREFIX}a.png`]);
    // The withdrawn answer is ignored when it still arrives.
    expect(h.demand.received('a.png', new Uint8Array([1]))).toBe(true);
    expect(h.demand.statsGet()).toMatchObject({ cancels: 2, fulls: 0, inFlight: 1 });
  });

  it('keeps a request while another caller still waits', async () => {
    const h = demandHarness();
    const abort = new AbortController();
    const first = h.demand.fetch('thumbnail', 'x.png', abort.signal);
    const second = h.demand.fetch('thumbnail', 'x.png');
    abort.abort();
    expect(await first).toBeNull();
    h.demand.received(`${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}x.png`, new Uint8Array([7]));
    expect(await second).toEqual(new Uint8Array([7]));
    expect(h.names().some((name) => name.startsWith(TEXTURES_COLLABORATION_CANCEL_PREFIX))).toBe(false);
  });

  it('fails on asset.missing, on timeout and when the room is left', async () => {
    const h = demandHarness();
    const missing = h.demand.fetch('full', 'gone.png');
    expect(h.demand.missing('gone.png')).toBe(true);
    expect(await missing).toBeNull();
    const slow = h.demand.fetch('full', 'slow.png');
    h.advance(TEXTURES_COLLABORATION_FETCH_TIMEOUT_MS);
    expect(await slow).toBeNull();
    const left = h.demand.fetch('thumbnail', 'left.png');
    h.demand.clear();
    expect(await left).toBeNull();
    expect(h.demand.statsGet()).toMatchObject({ failures: 2, inFlight: 0, queued: 0 });
    // A new fetch after the failure asks again.
    void h.demand.fetch('full', 'gone.png');
    expect(h.names().filter((name) => name === 'gone.png').length).toBe(2);
  });

  it('drops answers carrying content older than a revision', async () => {
    const h = demandHarness();
    const old = h.demand.fetch('full', 'wall.png');
    h.demand.invalidate(['wall.png']);
    expect(await old).toBeNull();
    expect(h.demand.received('wall.png', new Uint8Array([1]))).toBe(true);
    const fresh = h.demand.fetch('full', 'wall.png');
    h.demand.received('wall.png', new Uint8Array([2]));
    expect(await fresh).toEqual(new Uint8Array([2]));
  });

  it('never asks for names the relay would reject', async () => {
    const h = demandHarness();
    expect(texturesCollaborationDemandName('full', 'x'.repeat(600))).toBeNull();
    expect(await h.demand.fetch('thumbnail', 'x'.repeat(490))).toBeNull();
    expect(h.names()).toEqual([]);
  });
});

describe('texture thumbnail streams', () => {
  it('round-trips the image size and the encoded thumbnail', () => {
    const png = pngHeaderCreate(256, 128);
    const thumbnail = texturesCollaborationThumbnailDecode(texturesCollaborationThumbnailEncode(png, 2048, 1024));
    expect(thumbnail).toMatchObject({ width: 256, height: 128, sourceWidth: 2048, sourceHeight: 1024 });
    expect(thumbnail?.blob.type).toBe('image/png');
  });

  it('rejects malformed streams', () => {
    const png = pngHeaderCreate(4, 4);
    expect(texturesCollaborationThumbnailDecode(png)).toBeNull();
    expect(texturesCollaborationThumbnailDecode(texturesCollaborationThumbnailEncode(png, 0, 4))).toBeNull();
    const html = new TextEncoder().encode('<html>');
    expect(texturesCollaborationThumbnailDecode(texturesCollaborationThumbnailEncode(html, 4, 4))).toBeNull();
  });
});
