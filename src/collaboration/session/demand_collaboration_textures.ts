import type { ImageManagerThumbnail } from '@/texture/image_manager/image_manager_types.js';
import { textureImageSniff } from '@/texture/library/texture_image_sniff.js';
import {
  imageManagerNetworkStatsSet,
  type ImageManagerNetworkStats,
} from '@/texture/image_manager/image_manager_network_stats.js';

/**
 * Prefix of the asset name a member asks the owner for a texture's thumbnail
 * with (the rest is the texture id). The relay treats asset names as opaque, so
 * levels and cancels need no relay change; a plain texture id still asks for
 * the whole file, as it always did.
 */
export const TEXTURES_COLLABORATION_THUMBNAIL_PREFIX = 'aiworlded:thumb:';
/**
 * Prefix of the asset name a member withdraws an earlier request with (the rest
 * is the name it asked for): the owner drops it from its queue, or aborts its
 * stream.
 */
export const TEXTURES_COLLABORATION_CANCEL_PREFIX = 'aiworlded:cancel:';
/**
 * Capability an owner lists in its texture index when it serves thumbnails and
 * expects members to fetch textures when they need them.
 */
export const TEXTURES_COLLABORATION_ON_DEMAND_CAPABILITY = 'thumb';
/**
 * Local setting that turns on-demand textures off ("0"): an owner then stops
 * announcing them and a member downloads the whole library as before.
 */
export const TEXTURES_COLLABORATION_ON_DEMAND_SETTING = 'aiworlded.collaboration.texturesOnDemand';
/** Longest asset name the relay accepts. */
export const TEXTURES_COLLABORATION_ASSET_NAME_MAXIMUM = 512;
/** Thumbnails a member fetches at once. */
export const TEXTURES_COLLABORATION_THUMBNAILS_PARALLEL = 6;
/** Full textures a member fetches at once. */
export const TEXTURES_COLLABORATION_FULL_PARALLEL = 2;
/**
 * Requests a member sends per second at most, well below the relay's message
 * rate, so scrolling a large library leaves room for edits and presence.
 */
export const TEXTURES_COLLABORATION_REQUESTS_PER_SECOND = 20;
/** Requests a member may send at once before the pace applies. */
export const TEXTURES_COLLABORATION_REQUESTS_BURST = 20;
/** Time a member waits for one fetch before giving up. */
export const TEXTURES_COLLABORATION_FETCH_TIMEOUT_MS = 60_000;
/** Withdrawn names remembered while their answer may still arrive. */
const TEXTURES_COLLABORATION_CANCELLED_MAXIMUM = 4096;
/** Magic bytes of a thumbnail stream ("AWT1"). */
const TEXTURES_COLLABORATION_THUMBNAIL_MAGIC = [0x41, 0x57, 0x54, 0x31];
/** Header bytes of a thumbnail stream: magic, source width, source height. */
const TEXTURES_COLLABORATION_THUMBNAIL_HEADER = 12;
/** Largest source side a thumbnail header may claim. */
const TEXTURES_COLLABORATION_THUMBNAIL_SIDE_MAXIMUM = 1 << 16;

/** What a member fetches of a texture. */
export type TexturesCollaborationLevel = 'thumbnail' | 'full';

/** Bytes a member fetched from the owner, for the Debug Menu. */
export type TexturesCollaborationDemandStats = ImageManagerNetworkStats;

/** Timer functions (tests replace them). */
export interface TexturesCollaborationDemandClock {
  now: () => number;
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (timer: unknown) => void;
}

/** One request being queued or answered. */
interface TexturesCollaborationDemandRequest {
  name: string;
  level: TexturesCollaborationLevel;
  order: number;
  waiters: Set<(bytes: Uint8Array | null) => void>;
  sent: boolean;
  timer: unknown;
}

/**
 * Tells whether on-demand textures are on (they are unless the local setting
 * says "0").
 *
 * @returns True when on.
 */
export function texturesCollaborationOnDemandEnabled(): boolean {
  try {
    return globalThis.localStorage?.getItem(TEXTURES_COLLABORATION_ON_DEMAND_SETTING) !== '0';
  } catch {
    return true;
  }
}

/**
 * Returns the asset name a level of a texture is requested under.
 *
 * @param level Level.
 * @param id Texture id.
 * @returns Asset name, or null when it would be too long for the relay.
 */
export function texturesCollaborationDemandName(level: TexturesCollaborationLevel, id: string): string | null {
  const name = level === 'full' ? id : `${TEXTURES_COLLABORATION_THUMBNAIL_PREFIX}${id}`;
  return name.length > TEXTURES_COLLABORATION_ASSET_NAME_MAXIMUM - TEXTURES_COLLABORATION_CANCEL_PREFIX.length
    ? null
    : name;
}

/**
 * Packs a thumbnail for its stream: magic, the image's size (little-endian
 * 32-bit) and the encoded thumbnail.
 *
 * @param thumbnail Encoded thumbnail bytes.
 * @param sourceWidth Width of the full image.
 * @param sourceHeight Height of the full image.
 * @returns Stream bytes.
 */
export function texturesCollaborationThumbnailEncode(
  thumbnail: Uint8Array,
  sourceWidth: number,
  sourceHeight: number,
): Uint8Array {
  const bytes = new Uint8Array(TEXTURES_COLLABORATION_THUMBNAIL_HEADER + thumbnail.byteLength);
  bytes.set(TEXTURES_COLLABORATION_THUMBNAIL_MAGIC, 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(4, sourceWidth, true);
  view.setUint32(8, sourceHeight, true);
  bytes.set(thumbnail, TEXTURES_COLLABORATION_THUMBNAIL_HEADER);
  return bytes;
}

/**
 * Unpacks a thumbnail stream; anything malformed (or not a supported raster
 * image) is null.
 *
 * @param bytes Stream bytes.
 * @returns Thumbnail, or null.
 */
export function texturesCollaborationThumbnailDecode(bytes: Uint8Array): ImageManagerThumbnail | null {
  if (bytes.byteLength <= TEXTURES_COLLABORATION_THUMBNAIL_HEADER) return null;
  if (TEXTURES_COLLABORATION_THUMBNAIL_MAGIC.some((value, index) => bytes[index] !== value)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sourceWidth = view.getUint32(4, true);
  const sourceHeight = view.getUint32(8, true);
  const side = TEXTURES_COLLABORATION_THUMBNAIL_SIDE_MAXIMUM;
  if (sourceWidth < 1 || sourceHeight < 1 || sourceWidth > side || sourceHeight > side) return null;
  const image = bytes.slice(TEXTURES_COLLABORATION_THUMBNAIL_HEADER);
  const sniffed = textureImageSniff(image);
  if (sniffed === null) return null;
  const blob = new Blob([image], { type: sniffed.mime });
  return { blob, width: sniffed.width, height: sniffed.height, sourceWidth, sourceHeight };
}

/**
 * Member side of on-demand textures: fetches thumbnails and full textures from
 * the room owner when the image manager needs them. Requests for the same name
 * share one fetch; thumbnails go before full textures (each in request order),
 * a few at a time, and requests are paced below the relay's message rate. A
 * fetch nobody waits for any more is withdrawn (dropped from the queue, or a
 * cancel is sent to the owner). Every fetch settles: with the bytes, or null
 * when the owner reports the texture missing, the stream aborts, the room is
 * left or it times out.
 */
export class TexturesCollaborationDemand {
  private readonly send: (message: object) => void;
  private readonly clock: TexturesCollaborationDemandClock;
  private readonly requests = new Map<string, TexturesCollaborationDemandRequest>();
  private readonly cancelled = new Set<string>();
  private readonly stats: TexturesCollaborationDemandStats = {
    thumbnails: 0,
    thumbnailBytes: 0,
    fulls: 0,
    fullBytes: 0,
    cancels: 0,
    failures: 0,
    queued: 0,
    inFlight: 0,
  };
  private order = 0;
  private tokens = TEXTURES_COLLABORATION_REQUESTS_BURST;
  private stamp: number;
  private pumpTimer: unknown = null;

  /**
   * Creates the fetcher.
   *
   * @param send Sends a relay message.
   * @param clock Clock and timers.
   */
  constructor(send: (message: object) => void, clock: TexturesCollaborationDemandClock = texturesDemandClock()) {
    this.send = send;
    this.clock = clock;
    this.stamp = clock.now();
    imageManagerNetworkStatsSet(() => this.statsGet());
  }

  /**
   * Fetches a level of a texture.
   *
   * @param level Thumbnail or full file.
   * @param id Texture id.
   * @param signal Aborts this caller's interest.
   * @returns Bytes, or null.
   */
  fetch(level: TexturesCollaborationLevel, id: string, signal?: AbortSignal): Promise<Uint8Array | null> {
    const name = texturesCollaborationDemandName(level, id);
    if (name === null || signal?.aborted === true) return Promise.resolve(null);
    return new Promise((resolve) => {
      const request = this.requests.get(name) ?? this.requestCreate(name, level);
      request.waiters.add(resolve);
      signal?.addEventListener('abort', () => this.withdraw(request, resolve), { once: true });
      this.pump();
    });
  }

  /**
   * Takes a completed stream when it answers a fetch.
   *
   * @param name Asset name.
   * @param bytes Stream bytes.
   * @returns True when the stream was a fetch's (or a withdrawn one's) answer.
   */
  received(name: string, bytes: Uint8Array): boolean {
    if (this.cancelled.delete(name)) return true;
    const request = this.requests.get(name);
    if (request === undefined || !request.sent) return false;
    if (request.level === 'thumbnail') {
      this.stats.thumbnails += 1;
      this.stats.thumbnailBytes += bytes.byteLength;
    } else {
      this.stats.fulls += 1;
      this.stats.fullBytes += bytes.byteLength;
    }
    this.settle(request, bytes);
    return true;
  }

  /**
   * Fails a fetch the owner cannot answer (missing, or its stream aborted).
   *
   * @param name Asset name.
   * @returns True when it was a fetch's name.
   */
  missing(name: string): boolean {
    if (this.cancelled.delete(name)) return true;
    const request = this.requests.get(name);
    if (request === undefined) return false;
    this.stats.failures += 1;
    this.settle(request, null);
    return true;
  }

  /**
   * Fails the fetches of textures whose content changed: an answer still on its
   * way carries the old content and is ignored.
   *
   * @param ids Texture ids.
   */
  invalidate(ids: Iterable<string>): void {
    for (const id of ids) {
      (['thumbnail', 'full'] as const).forEach((level) => {
        const name = texturesCollaborationDemandName(level, id);
        const request = name === null ? undefined : this.requests.get(name);
        if (request === undefined) return;
        if (request.sent) this.cancelledAdd(request.name);
        this.settle(request, null);
      });
    }
  }

  /**
   * Tells whether a name is being fetched.
   *
   * @param name Asset name.
   * @returns True while queued or in flight.
   */
  has(name: string): boolean {
    return this.requests.has(name);
  }

  /**
   * Returns what was fetched so far.
   *
   * @returns Counts and bytes.
   */
  statsGet(): TexturesCollaborationDemandStats {
    let queued = 0;
    let inFlight = 0;
    this.requests.forEach((request) => (request.sent ? (inFlight += 1) : (queued += 1)));
    return { ...this.stats, queued, inFlight };
  }

  /** Fails every fetch (the room was left or the connection lost). */
  clear(): void {
    [...this.requests.values()].forEach((request) => this.settle(request, null));
    this.cancelled.clear();
    if (this.pumpTimer !== null) this.clock.clearTimeout(this.pumpTimer);
    this.pumpTimer = null;
  }

  /**
   * Queues a new request.
   *
   * @param name Asset name.
   * @param level Level.
   * @returns Request.
   */
  private requestCreate(name: string, level: TexturesCollaborationLevel): TexturesCollaborationDemandRequest {
    const request: TexturesCollaborationDemandRequest = {
      name,
      level,
      order: this.order++,
      waiters: new Set(),
      sent: false,
      timer: null,
    };
    this.cancelled.delete(name);
    this.requests.set(name, request);
    return request;
  }

  /**
   * Drops one caller's interest; a request nobody waits for is withdrawn.
   *
   * @param request Request.
   * @param resolve The caller's resolver (settled with null).
   */
  private withdraw(request: TexturesCollaborationDemandRequest, resolve: (bytes: Uint8Array | null) => void): void {
    if (!request.waiters.delete(resolve)) return;
    resolve(null);
    if (request.waiters.size > 0 || this.requests.get(request.name) !== request) return;
    this.stats.cancels += 1;
    if (request.sent) {
      this.cancelledAdd(request.name);
      this.send({ t: 'asset.request', name: `${TEXTURES_COLLABORATION_CANCEL_PREFIX}${request.name}` });
    }
    this.settle(request, null);
  }

  /**
   * Ends a request and wakes its callers.
   *
   * @param request Request.
   * @param bytes Bytes, or null.
   */
  private settle(request: TexturesCollaborationDemandRequest, bytes: Uint8Array | null): void {
    if (this.requests.get(request.name) === request) this.requests.delete(request.name);
    if (request.timer !== null) this.clock.clearTimeout(request.timer);
    request.timer = null;
    const waiters = [...request.waiters];
    request.waiters.clear();
    waiters.forEach((resolve) => resolve(bytes));
    this.pump();
  }

  /** Sends queued requests while slots and the pace allow. */
  private pump(): void {
    this.refill();
    for (const level of ['thumbnail', 'full'] as const) {
      const parallel =
        level === 'thumbnail' ? TEXTURES_COLLABORATION_THUMBNAILS_PARALLEL : TEXTURES_COLLABORATION_FULL_PARALLEL;
      let busy = this.inFlight(level);
      for (const request of this.queued(level)) {
        if (busy >= parallel) break;
        if (this.tokens < 1) return this.pumpLater();
        this.tokens -= 1;
        busy += 1;
        this.requestSend(request);
      }
    }
  }

  /**
   * Sends one request and starts its timeout.
   *
   * @param request Request.
   */
  private requestSend(request: TexturesCollaborationDemandRequest): void {
    request.sent = true;
    request.timer = this.clock.setTimeout(() => {
      this.stats.failures += 1;
      this.cancelledAdd(request.name);
      this.settle(request, null);
    }, TEXTURES_COLLABORATION_FETCH_TIMEOUT_MS);
    this.send({ t: 'asset.request', name: request.name });
  }

  /**
   * Counts the requests of a level in flight.
   *
   * @param level Level.
   * @returns Count.
   */
  private inFlight(level: TexturesCollaborationLevel): number {
    let count = 0;
    this.requests.forEach((request) => (count += request.sent && request.level === level ? 1 : 0));
    return count;
  }

  /**
   * Lists the queued requests of a level, oldest first.
   *
   * @param level Level.
   * @returns Requests.
   */
  private queued(level: TexturesCollaborationLevel): TexturesCollaborationDemandRequest[] {
    return [...this.requests.values()]
      .filter((request) => !request.sent && request.level === level)
      .sort((a, b) => a.order - b.order);
  }

  /**
   * Remembers a withdrawn name whose answer may still arrive (at most a few
   * thousand, oldest forgotten first).
   *
   * @param name Asset name.
   */
  private cancelledAdd(name: string): void {
    this.cancelled.add(name);
    if (this.cancelled.size > TEXTURES_COLLABORATION_CANCELLED_MAXIMUM)
      this.cancelled.delete(this.cancelled.values().next().value as string);
  }

  /** Refills the pace tokens. */
  private refill(): void {
    const now = this.clock.now();
    const gained = ((now - this.stamp) / 1000) * TEXTURES_COLLABORATION_REQUESTS_PER_SECOND;
    this.tokens = Math.min(TEXTURES_COLLABORATION_REQUESTS_BURST, this.tokens + Math.max(0, gained));
    this.stamp = now;
  }

  /** Runs the pump again once a token is back. */
  private pumpLater(): void {
    if (this.pumpTimer !== null) return;
    const wait = Math.ceil(((1 - this.tokens) / TEXTURES_COLLABORATION_REQUESTS_PER_SECOND) * 1000);
    this.pumpTimer = this.clock.setTimeout(
      () => {
        this.pumpTimer = null;
        this.pump();
      },
      Math.max(1, wait),
    );
  }
}

/**
 * Returns the real clock and timers.
 *
 * @returns Clock.
 */
function texturesDemandClock(): TexturesCollaborationDemandClock {
  return {
    now: () => Date.now(),
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  };
}
