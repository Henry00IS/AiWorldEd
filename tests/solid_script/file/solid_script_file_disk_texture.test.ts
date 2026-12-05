import { afterEach, describe, expect, it } from 'vitest';
import { ZipReader } from '@/io/zip/zip_reader.js';
import { solidScriptDocumentDefault } from '@/solid_script/document/solid_script_document.js';
import { solidScriptFileEncode } from '@/solid_script/file/solid_script_file.js';
import { createTextureBrowserDiskEntry } from '@/texture/library/texture_browser_entry.js';
import { TextureLibrary } from '@/texture/library/texture_library.js';
import { getTextureMapCache } from '@/texture/library/texture_map_cache.js';
import { mockObjectUrlApis } from '../../texture/library/utils_object_url_test.js';

/** Image bytes that only the project folder holds. */
const BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]);

describe('.aiscript texture resources', () => {
  afterEach(() => getTextureMapCache().setLibrary(null));

  it('carry the bytes of a project texture read from disk, not its empty placeholder', async () => {
    mockObjectUrlApis();
    const entry = createTextureBrowserDiskEntry(
      { path: 'walls/brick.png', name: 'brick.png', size: BYTES.length, lastModified: 1 },
      'image/png',
      async () => new File([BYTES], 'brick.png', { type: 'image/png' }),
    );
    expect(entry.sourceFile.size).toBe(0);
    const library = new TextureLibrary();
    library.entriesUpsert([entry]);
    getTextureMapCache().setLibrary(library);
    const document = {
      ...solidScriptDocumentDefault(),
      resources: [{ name: 'brick', kind: 'Texture' as const, textureId: entry.id }],
    };
    const zip = await ZipReader.open(await solidScriptFileEncode(document));
    const image = zip.entry('resources/brick.png');
    if (!image) throw new Error('Expected resources/brick.png');
    expect(new Uint8Array(await (await zip.read(image)).arrayBuffer())).toEqual(BYTES);
  });
});
