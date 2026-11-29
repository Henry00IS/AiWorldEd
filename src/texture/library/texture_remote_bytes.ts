/**
 * Files of room textures that stay with the room owner: their library entry
 * holds an empty placeholder file, and whoever needs the real bytes (saving a
 * level that embeds them, exporting a model) resolves the placeholder here,
 * which fetches them from the owner.
 */
const textureRemoteBytesFetchers = new WeakMap<Blob, () => Promise<Blob | null>>();

/**
 * Registers how to fetch the bytes behind a placeholder file.
 *
 * @param placeholder Empty placeholder file of a library entry.
 * @param fetch Fetches the real file, or null when it cannot be had.
 */
export function textureRemoteBytesRegister(placeholder: Blob, fetch: () => Promise<Blob | null>): void {
  textureRemoteBytesFetchers.set(placeholder, fetch);
}

/**
 * Tells whether a file is a placeholder of a room texture.
 *
 * @param blob File.
 * @returns True when its bytes stay with the room owner.
 */
export function textureRemoteBytesIs(blob: Blob): boolean {
  return textureRemoteBytesFetchers.has(blob);
}

/**
 * Returns a file's bytes: the file itself, or for a placeholder of a room
 * texture the file fetched from the room owner (the placeholder when that
 * fails).
 *
 * @param blob File or placeholder.
 * @returns File with the bytes.
 */
export async function textureBlobResolve(blob: Blob): Promise<Blob> {
  const fetch = textureRemoteBytesFetchers.get(blob);
  if (fetch === undefined) return blob;
  return (await fetch().catch(() => null)) ?? blob;
}
