import { getImageManager } from '@/texture/image_manager/image_manager_shared.js';
import type { ImageManagerRemote, ImageManagerSource } from '@/texture/image_manager/image_manager_types.js';
import { textureEmbeddedIdIs } from '@/texture/embedded/texture_embedded_id.js';
import { textureRemoteBytesRegister } from './texture_remote_bytes.js';

/** One texture listed in the texture browser grid. */
export interface TextureBrowserEntry {
  /** Stable unique id for selection (usually relative path). */
  id: string;
  /** Short label shown under the thumbnail. */
  displayName: string;
  /** Original file name including extension. */
  fileName: string;
  /** Path relative to the opened folder root. */
  relativePath: string;
  /** Object URL used for the preview image (must be revoked on dispose). */
  previewObjectUrl: string;
  /** MIME type from the File, when available. */
  mimeType: string;
  /** File size in bytes. */
  byteSize: number;
  /** Source File object for later Three.js texture loading. */
  sourceFile: File;
  /**
   * SHA-256 of the file's bytes when known (project files, from the hash cache
   * in AiWorldEd/.Local): a store id with this hash shows this file.
   */
  sha256?: string;
  /**
   * Fetches the image from the room owner: set for room textures whose file
   * stays with the owner (sourceFile is then an empty placeholder).
   */
  remote?: ImageManagerRemote;
  /**
   * Reads the file from disk: set for project files that are not kept in memory
   * (sourceFile is then an empty placeholder).
   */
  read?: () => Promise<File | null>;
}

/** A file on disk, known without reading it. */
export interface TextureBrowserFileRecord {
  path: string;
  name: string;
  size: number;
  lastModified: number;
}

/**
 * Creates a browser entry for a file on disk without reading it: its bytes are
 * read when its thumbnail, its full image or the file itself is needed, and not
 * kept.
 *
 * @param record File on disk; its path becomes the id.
 * @param mimeType Image type.
 * @param read Reads the file, or null when it cannot be read.
 * @returns Entry with an empty placeholder file and a live object URL.
 */
export function createTextureBrowserDiskEntry(
  record: TextureBrowserFileRecord,
  mimeType: string,
  read: () => Promise<File | null>,
): TextureBrowserEntry {
  const file = new File([], record.name, { type: mimeType, lastModified: record.lastModified });
  const entry: TextureBrowserEntry = {
    id: record.path,
    displayName: stripExtension(record.name),
    fileName: record.name,
    relativePath: record.path,
    previewObjectUrl: URL.createObjectURL(file),
    mimeType,
    byteSize: record.size,
    sourceFile: file,
    read,
  };
  textureRemoteBytesRegister(file, read);
  getImageManager().sourceSet(textureBrowserEntryImageSource(entry, 'project'));
  return entry;
}

/**
 * Returns an entry's file, read from disk when it is not kept in memory.
 *
 * @param entry Entry.
 * @returns File (the empty placeholder when it cannot be read).
 */
export async function textureBrowserEntryFile(entry: TextureBrowserEntry): Promise<File> {
  return (await entry.read?.()) ?? entry.sourceFile;
}

/**
 * Returns the size of the file {@link textureBrowserEntryFile} gives.
 *
 * @param entry Entry.
 * @returns Bytes.
 */
export function textureBrowserEntryFileSize(entry: TextureBrowserEntry): number {
  return entry.read === undefined ? entry.sourceFile.size : entry.byteSize;
}

/**
 * Creates a browser entry from a File and relative path.
 *
 * And registers its image with the image manager (keyed by the object URL).
 *
 * @param file Browser File from the folder scan.
 * @param relativePath Path relative to the opened root folder.
 * @param origin Where it comes from, shown in the Debug Menu (folder, project,
 *   embedded, collaboration).
 * @returns Texture browser entry with a live object URL.
 */
export function createTextureBrowserEntry(file: File, relativePath: string, origin = 'folder'): TextureBrowserEntry {
  const previewObjectUrl = URL.createObjectURL(file);
  const entry: TextureBrowserEntry = {
    id: relativePath,
    displayName: stripExtension(file.name),
    fileName: file.name,
    relativePath,
    previewObjectUrl,
    mimeType: file.type || 'application/octet-stream',
    byteSize: file.size,
    sourceFile: file,
  };
  getImageManager().sourceSet(textureBrowserEntryImageSource(entry, origin));
  return entry;
}

/**
 * Creates a browser entry for a texture whose file stays with the room owner:
 * it lists at once, and its thumbnail and full image are fetched when shown.
 *
 * @param id Texture id.
 * @param fileName File name.
 * @param byteSize Size of the owner's file, when known.
 * @param remote Fetches the levels from the owner.
 * @returns Entry with an empty placeholder file and a live object URL.
 */
export function createTextureBrowserRemoteEntry(
  id: string,
  fileName: string,
  byteSize: number,
  remote: ImageManagerRemote,
): TextureBrowserEntry {
  const file = new File([], fileName);
  let kept: Blob | null = null;
  // Bytes someone needed as a file (saving a level that embeds them, an export) are kept, so
  // the next save, and showing the texture, reuse them instead of fetching them again.
  const keep = async (): Promise<Blob | null> => (kept ??= await remote.full(new AbortController().signal));
  const held: ImageManagerRemote = {
    ...remote,
    full: (signal) => (kept === null ? remote.full(signal) : Promise.resolve(kept)),
  };
  const entry: TextureBrowserEntry = {
    id,
    displayName: stripExtension(fileName),
    fileName,
    relativePath: id,
    previewObjectUrl: URL.createObjectURL(file),
    mimeType: 'application/octet-stream',
    byteSize,
    sourceFile: file,
    remote: held,
  };
  textureRemoteBytesRegister(file, keep);
  getImageManager().sourceSet(textureBrowserEntryImageSource(entry, 'collaboration'));
  return entry;
}

/**
 * Describes an entry's image for the image manager.
 *
 * @param entry Entry.
 * @param origin Where it comes from.
 * @returns Image source (name, file and hash follow the entry).
 */
export function textureBrowserEntryImageSource(entry: TextureBrowserEntry, origin: string): ImageManagerSource {
  return {
    name: entry.fileName,
    origin,
    blob: entry.sourceFile,
    url: entry.previewObjectUrl,
    hash: () => entry.sha256,
    path: () => textureBrowserEntryPath(entry),
    ...(entry.remote === undefined ? {} : { remote: entry.remote }),
    ...(entry.read === undefined ? {} : { read: entry.read }),
  };
}

/**
 * Returns where an entry is listed: its path relative to the project (forward
 * slashes, no leading one), or the display name of an embedded texture.
 *
 * @param entry Entry.
 * @returns Path such as "textures/decals/dirt.png".
 */
export function textureBrowserEntryPath(entry: TextureBrowserEntry): string {
  if (textureEmbeddedIdIs(entry.id)) return entry.displayName;
  return (entry.relativePath || entry.fileName).replace(/\\/g, '/').replace(/^\/+/, '');
}

/**
 * Releases the object URL held by an entry; the image manager lets go of its
 * image once nothing uses it any more.
 *
 * @param entry Entry whose preview URL should be revoked.
 */
export function revokeTextureBrowserEntry(entry: TextureBrowserEntry): void {
  getImageManager().sourceRemove(entry.previewObjectUrl);
  URL.revokeObjectURL(entry.previewObjectUrl);
}

/**
 * Strips the last extension from a file name.
 *
 * @param fileName File name.
 * @returns Stem without extension.
 */
function stripExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex <= 0) return fileName;
  return fileName.slice(0, dotIndex);
}
