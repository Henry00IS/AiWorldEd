import { textureBrowserEntryFileSize } from '@/texture/library/texture_browser_entry.js';
import { isDefaultCheckerTextureId } from '@/texture/library/texture_id.js';
import { textureEmbeddedIdIs } from '@/texture/embedded/texture_embedded_id.js';
import type { TextureLibrary } from '@/texture/library/texture_library.js';
import {
  TEXTURES_COLLABORATION_REVISION_IDS_MAXIMUM,
  TEXTURES_COLLABORATION_REVISION_INTERVAL_MS,
  texturesCollaborationNameClean,
  texturesCollaborationRevisionEncode,
} from '@/collaboration/session/revision_collaboration_textures.js';
import {
  TEXTURES_COLLABORATION_ON_DEMAND_CAPABILITY,
  texturesCollaborationOnDemandEnabled,
} from '@/collaboration/session/demand_collaboration_textures.js';

/**
 * Asset name of a texture index notice: every texture the owner offers. Like
 * the revision notice it has no image extension, so it never collides with a
 * texture id.
 */
export const TEXTURES_COLLABORATION_INDEX_NAME = 'aiworlded:texture-index';
/** Textures a member downloads at once ahead of use. */
export const TEXTURES_COLLABORATION_PREFETCH_PARALLEL = 4;

/** Sends one member an index notice. */
export type TexturesCollaborationIndexDeliver = (to: number, bytes: Uint8Array) => void;

/**
 * Owner side of the texture index: tells each member which textures the owner
 * offers, when the member joins and after the owner's library changes (a
 * project folder file added, changed, removed or renamed), at most once per
 * interval however many files change at once.
 */
export class TexturesCollaborationIndexPublisher {
  private readonly libraryGet: () => TextureLibrary | null;
  private readonly limit: () => number;
  private readonly deliver: TexturesCollaborationIndexDeliver;
  private readonly onDemand: () => boolean;
  private readonly members: Set<number>;
  private observed: string;
  private generation: number;
  private publishedAt: number;
  private timer: ReturnType<typeof setTimeout> | null;

  /**
   * Creates the publisher.
   *
   * @param libraryGet Returns the owner's texture library.
   * @param limit Returns the largest asset the relay accepts.
   * @param deliver Sends a notice to one member.
   * @param onDemand Tells whether to announce on-demand thumbnails and
   *   textures.
   */
  constructor(
    libraryGet: () => TextureLibrary | null,
    limit: () => number,
    deliver: TexturesCollaborationIndexDeliver,
    onDemand: () => boolean = texturesCollaborationOnDemandEnabled,
  ) {
    this.onDemand = onDemand;
    this.libraryGet = libraryGet;
    this.limit = limit;
    this.deliver = deliver;
    this.members = new Set();
    this.observed = this.stamp();
    this.generation = 0;
    this.publishedAt = -Infinity;
    this.timer = null;
  }

  /**
   * Sends a joining member the current index.
   *
   * @param to Member.
   */
  memberAdd(to: number): void {
    this.members.add(to);
    this.deliver(to, this.encode(++this.generation));
  }

  /**
   * Forgets a member that left.
   *
   * @param to Member.
   */
  forgetMember(to: number): void {
    this.members.delete(to);
  }

  /** Notices a library change and schedules the next index notice. */
  poll(): void {
    const stamp = this.stamp();
    if (stamp === this.observed) return;
    this.observed = stamp;
    if (this.timer !== null || this.members.size === 0) return;
    const delay = Math.max(0, this.publishedAt + TEXTURES_COLLABORATION_REVISION_INTERVAL_MS - Date.now());
    this.timer = setTimeout(() => this.publish(), delay);
  }

  /** Forgets every member and cancels a pending notice. */
  clear(): void {
    this.members.clear();
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Sends every member the current index. */
  private publish(): void {
    this.timer = null;
    this.publishedAt = Date.now();
    this.observed = this.stamp();
    const bytes = this.encode(++this.generation);
    this.members.forEach((to) => this.deliver(to, bytes));
  }

  /**
   * Returns a key that changes whenever textures were added, replaced or
   * removed.
   *
   * @returns Library revision and entry count.
   */
  private stamp(): string {
    const library = this.libraryGet();
    return library === null ? '' : `${library.getRevision()}:${library.getEntryCount()}`;
  }

  /**
   * Encodes the ids of every sendable texture, capped at the notice limit, with
   * the names embedded textures were imported under (their ids are content
   * hashes), and, when on-demand textures are on, that capability and each
   * file's size.
   *
   * @param generation Notice generation.
   * @returns Notice bytes.
   */
  private encode(generation: number): Uint8Array {
    const limit = this.limit();
    const entries = (this.libraryGet()?.getEntries() ?? [])
      .filter((entry) => !isDefaultCheckerTextureId(entry.id) && textureBrowserEntryFileSize(entry) <= limit)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .slice(0, TEXTURES_COLLABORATION_REVISION_IDS_MAXIMUM);
    const names = new Map<string, string>();
    entries.forEach((entry) => {
      const name = textureEmbeddedIdIs(entry.id) ? texturesCollaborationNameClean(entry.displayName) : null;
      if (name !== null) names.set(entry.id, name);
    });
    const extras = this.onDemand()
      ? {
          capabilities: [TEXTURES_COLLABORATION_ON_DEMAND_CAPABILITY],
          sizes: new Map(entries.map((entry) => [entry.id, textureBrowserEntryFileSize(entry)])),
        }
      : null;
    return texturesCollaborationRevisionEncode(
      generation,
      entries.map((entry) => entry.id),
      names,
      extras,
    );
  }
}

/**
 * Member side of the texture index: keeps the library in line with what the
 * owner offers, dropping textures the owner no longer has and downloading new
 * ones a few at a time in the background, after the room scene synchronized, so
 * every owner texture becomes available for use. An owner that serves textures
 * on demand has its new textures only listed (they are fetched when shown).
 */
export class TexturesCollaborationPrefetch {
  private readonly libraryGet: () => TextureLibrary | null;
  private readonly request: (id: string) => Promise<void>;
  private readonly removed: (ids: ReadonlySet<string>) => void;
  private offered: Set<string> | null;
  private names: ReadonlyMap<string, string>;
  private queue: string[];
  private running: number;
  private ready: boolean;
  private onDemand: boolean;
  private readonly listed: (ids: readonly string[]) => void;

  /**
   * Creates the prefetch.
   *
   * @param libraryGet Returns the member's texture library.
   * @param request Downloads one texture; resolves when it arrived or failed.
   * @param removed Rebuilds nodes using textures the owner removed.
   * @param listed Lists offered textures the library lacks without downloading
   *   them (on-demand owners).
   */
  constructor(
    libraryGet: () => TextureLibrary | null,
    request: (id: string) => Promise<void>,
    removed: (ids: ReadonlySet<string>) => void,
    listed: (ids: readonly string[]) => void = () => undefined,
  ) {
    this.onDemand = false;
    this.listed = listed;
    this.libraryGet = libraryGet;
    this.request = request;
    this.removed = removed;
    this.offered = null;
    this.names = new Map();
    this.queue = [];
    this.running = 0;
    this.ready = false;
  }

  /**
   * Returns the owner's display name of a texture.
   *
   * @param id Texture id.
   * @returns Clean name, or null when the index named none.
   */
  nameOf(id: string): string | null {
    return this.names.get(id) ?? null;
  }

  /**
   * Tells whether the owner serves textures on demand.
   *
   * @returns True after an index announcing it.
   */
  isOnDemand(): boolean {
    return this.onDemand;
  }

  /**
   * Returns the textures the owner offers.
   *
   * @returns Texture ids, or null before the first index arrived.
   */
  offeredIds(): ReadonlySet<string> | null {
    return this.offered;
  }

  /**
   * Applies an index notice.
   *
   * @param ids Every texture the owner offers.
   * @param names Owner display names per id (already cleaned).
   * @param onDemand True when the owner serves textures on demand: missing ones
   *   are only listed, and fetched when shown.
   */
  indexApply(
    ids: ReadonlySet<string>,
    names: ReadonlyMap<string, string> = this.names,
    onDemand: boolean = this.onDemand,
  ): void {
    this.onDemand = onDemand;
    this.offered = new Set(ids);
    this.names = names;
    const library = this.libraryGet();
    if (library === null) return;
    const renamed = library.getEntries().filter((entry) => {
      const name = names.get(entry.id);
      if (name === undefined || entry.displayName === name) return false;
      entry.displayName = name;
      return true;
    });
    // Upserting the same entries keeps their previews and bumps the revision.
    if (renamed.length > 0) library.entriesUpsert(renamed);
    const gone = new Set(
      library
        .getEntries()
        .map((entry) => entry.id)
        .filter((id) => !isDefaultCheckerTextureId(id) && !ids.has(id)),
    );
    if (gone.size > 0 && library.entriesRemove(gone) > 0) this.removed(gone);
    const missing = [...ids].filter((id) => library.getEntryById(id) === null);
    if (onDemand) {
      this.queue = [];
      if (missing.length > 0) this.listed(missing);
      return;
    }
    this.queue = missing;
    this.pump();
  }

  /** Starts downloading once the room scene synchronized. */
  start(): void {
    this.ready = true;
    if (this.offered !== null) this.indexApply(this.offered);
  }

  /** Stops downloading and forgets the index. */
  clear(): void {
    this.offered = null;
    this.names = new Map();
    this.queue = [];
    this.ready = false;
    this.onDemand = false;
  }

  /** Starts downloads while slots are free. */
  private pump(): void {
    const library = this.libraryGet();
    while (this.ready && library !== null && this.running < TEXTURES_COLLABORATION_PREFETCH_PARALLEL) {
      const id = this.queue.shift();
      if (id === undefined) return;
      if (library.getEntryById(id) !== null) continue;
      this.running += 1;
      void this.request(id).finally(() => {
        this.running -= 1;
        this.pump();
      });
    }
  }
}
