import { getImageManager } from '@/texture/image_manager/image_manager_shared.js';
import type { ImageManagerRemote } from '@/texture/image_manager/image_manager_types.js';
import { createTextureBrowserRemoteEntry, type TextureBrowserEntry } from '@/texture/library/texture_browser_entry.js';
import { textureBrowserEntryImageSource } from '@/texture/library/texture_browser_entry.js';
import { textureImageSniff } from '@/texture/library/texture_image_sniff.js';
import type { TextureLibrary } from '@/texture/library/texture_library.js';
import { textureEmbeddedFallbackName, textureEmbeddedIdIs } from '@/texture/embedded/texture_embedded_id.js';
import {
  TexturesCollaborationDemand,
  texturesCollaborationThumbnailDecode,
  texturesCollaborationThumbnailEncode,
} from '@/collaboration/session/demand_collaboration_textures.js';

/** A thumbnail ready to stream to a member. */
export interface TexturesCollaborationThumbnailPrepared {
  bytes: Uint8Array;
  mime: string;
}

/**
 * Reads an owner's thumbnail of a library file to stream it: the one its image
 * manager keeps (made once, shared with its own texture browser), so serving
 * holds no extra full image.
 *
 * @param entry Owner library entry.
 * @returns Stream bytes and image type, or null when no thumbnail can be made.
 */
export async function texturesCollaborationThumbnailPrepare(
  entry: TextureBrowserEntry,
): Promise<TexturesCollaborationThumbnailPrepared | null> {
  const manager = getImageManager();
  if (!manager.has(entry.previewObjectUrl)) manager.sourceSet(textureBrowserEntryImageSource(entry, 'texture'));
  const handle = manager.acquireThumbnail(entry.previewObjectUrl);
  if (handle === null) return null;
  try {
    const thumbnail = await handle.ready;
    if (thumbnail === null) return null;
    const image = new Uint8Array(await thumbnail.blob.arrayBuffer());
    const mime = /^image\/[\w.+-]+$/.test(thumbnail.blob.type) ? thumbnail.blob.type : 'image/webp';
    return { bytes: texturesCollaborationThumbnailEncode(image, thumbnail.sourceWidth, thumbnail.sourceHeight), mime };
  } catch {
    return null;
  } finally {
    handle.release();
  }
}

/**
 * Member side library entries of an on-demand owner: every texture the owner
 * offers is listed at once with an empty placeholder file, and its thumbnail
 * and full file are fetched through {@link TexturesCollaborationDemand} when the
 * image manager needs them.
 */
export class TexturesCollaborationRemoteEntries {
  private readonly demand: TexturesCollaborationDemand;
  private readonly libraryGet: () => TextureLibrary | null;
  private readonly nameOf: (id: string) => string | null;
  private readonly owned = new WeakSet<TextureBrowserEntry>();
  private sizes: ReadonlyMap<string, number> = new Map();

  /**
   * Creates the entry factory.
   *
   * @param demand Fetches from the owner.
   * @param libraryGet Returns the member's texture library.
   * @param nameOf Returns the owner's display name of a texture.
   */
  constructor(
    demand: TexturesCollaborationDemand,
    libraryGet: () => TextureLibrary | null,
    nameOf: (id: string) => string | null,
  ) {
    this.demand = demand;
    this.libraryGet = libraryGet;
    this.nameOf = nameOf;
  }

  /**
   * Remembers the file sizes the owner's index listed.
   *
   * @param sizes Size per id.
   */
  sizesSet(sizes: ReadonlyMap<string, number>): void {
    this.sizes = sizes;
  }

  /**
   * Lists textures in the library without their files; an id the library
   * already holds, from a file or from this room, is left as it is, while a
   * placeholder of an earlier room is replaced.
   *
   * @param ids Texture ids.
   * @returns Ids listed now.
   */
  list(ids: Iterable<string>): Set<string> {
    const library = this.libraryGet();
    const listed = new Set<string>();
    if (library === null) return listed;
    const stale = new Set<string>();
    const entries: TextureBrowserEntry[] = [];
    for (const id of new Set(ids)) {
      const existing = library.getEntryById(id);
      if (existing !== null && (existing.remote === undefined || this.owned.has(existing))) continue;
      if (existing !== null) stale.add(id);
      entries.push(this.entryCreate(id));
      listed.add(id);
    }
    if (stale.size > 0) library.entriesRemove(stale);
    library.entriesAppend(entries);
    return listed;
  }

  /**
   * Tells whether an entry is a placeholder listed by this room.
   *
   * @param entry Entry.
   * @returns True when its file stays with this room's owner.
   */
  owns(entry: TextureBrowserEntry | null): boolean {
    return entry !== null && this.owned.has(entry);
  }

  /**
   * Creates one placeholder entry.
   *
   * @param id Texture id.
   * @returns Entry.
   */
  private entryCreate(id: string): TextureBrowserEntry {
    const parts = id.split(/[\\/]/);
    const fileName = parts[parts.length - 1] || id;
    const entry = createTextureBrowserRemoteEntry(id, fileName, this.sizes.get(id) ?? 0, this.remoteFor(id));
    entry.displayName =
      this.nameOf(id) ?? (textureEmbeddedIdIs(id) ? textureEmbeddedFallbackName(id) : entry.displayName);
    this.owned.add(entry);
    return entry;
  }

  /**
   * Returns how the image manager fetches one texture's levels.
   *
   * @param id Texture id.
   * @returns Remote image source.
   */
  private remoteFor(id: string): ImageManagerRemote {
    let fetched = 0;
    const count = (bytes: Uint8Array | null): Uint8Array | null => {
      fetched += bytes?.byteLength ?? 0;
      return bytes;
    };
    return {
      thumbnail: async (signal) => {
        const bytes = count(await this.demand.fetch('thumbnail', id, signal));
        return bytes === null ? null : texturesCollaborationThumbnailDecode(bytes);
      },
      full: async (signal) => {
        const bytes = count(await this.demand.fetch('full', id, signal));
        const sniffed = bytes === null ? null : textureImageSniff(bytes);
        return bytes === null || sniffed === null ? null : new Blob([new Uint8Array(bytes)], { type: sniffed.mime });
      },
      fetchedBytes: () => fetched,
    };
  }
}
