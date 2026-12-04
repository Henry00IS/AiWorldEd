import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProjectFileSystem } from '@/project/fs/project_file_system.js';
import { ProjectFileSystemHandle } from '@/project/fs/project_file_system_handle.js';
import { ProjectScanner } from '@/project/scan/project_scanner.js';
import { ProjectTextureSync } from '@/project/textures/project_texture_sync.js';
import { textureBrowserEntryFile, textureBrowserEntryFileSize } from '@/texture/library/texture_browser_entry.js';
import { TextureLibrary } from '@/texture/library/texture_library.js';
import { textureBlobResolve } from '@/texture/library/texture_remote_bytes.js';
import { sha256Hex } from '@/utils/utils_sha256.js';
import { mockObjectUrlApis } from '../../texture/library/utils_object_url_test.js';
import { PROJECT_MOCK_PNG, ProjectMockDirectoryHandle } from '../fs/project_mock_directory_handle.js';

/**
 * Builds a project whose file system hashes files itself, as the desktop app
 * does, because reading one copies it into memory.
 *
 * @returns Parts of the fixture.
 */
function diskFixture() {
  const root = new ProjectMockDirectoryHandle('game');
  root.put('wall/brick.png', PROJECT_MOCK_PNG);
  root.put('floor.png', PROJECT_MOCK_PNG);
  const fileSystem: ProjectFileSystem = new ProjectFileSystemHandle(root.asHandle());
  const hash = vi.fn(() => sha256Hex(PROJECT_MOCK_PNG));
  fileSystem.fileHash = hash;
  const reads = vi.spyOn(fileSystem, 'fileRead');
  const library = new TextureLibrary();
  const sync = new ProjectTextureSync(fileSystem, library, () => null);
  const texturesRead = () => reads.mock.calls.map(([path]) => path).filter((path) => path.endsWith('.png'));
  return { fileSystem, hash, library, sync, texturesRead };
}

describe('ProjectTextureSync with files that stay on disk', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists and hashes every texture without reading one into memory', async () => {
    mockObjectUrlApis();
    const { fileSystem, library, sync, texturesRead } = diskFixture();
    await sync.sync(await new ProjectScanner().scan(fileSystem));
    const entry = library.getEntryById('wall/brick.png')!;
    expect(texturesRead()).toEqual([]);
    expect(entry.sourceFile.size).toBe(0);
    expect(textureBrowserEntryFileSize(entry)).toBe(PROJECT_MOCK_PNG.length);
    expect(entry.sha256).toBe(await sha256Hex(PROJECT_MOCK_PNG));
  });

  it('reads the file when it is needed', async () => {
    mockObjectUrlApis();
    const { fileSystem, library, sync, texturesRead } = diskFixture();
    await sync.sync(await new ProjectScanner().scan(fileSystem));
    const entry = library.getEntryById('floor.png')!;
    expect((await textureBrowserEntryFile(entry)).size).toBe(PROJECT_MOCK_PNG.length);
    expect((await textureBlobResolve(entry.sourceFile)).size).toBe(PROJECT_MOCK_PNG.length);
    expect(texturesRead()).toEqual(['floor.png', 'floor.png']);
  });

  it('lists textures before they are hashed, then tells listeners again', async () => {
    mockObjectUrlApis();
    const { fileSystem, hash, library, sync } = diskFixture();
    const listedWhenHashing: boolean[] = [];
    hash.mockImplementation(async () => {
      listedWhenHashing.push(library.getEntryById('floor.png') !== null);
      return sha256Hex(PROJECT_MOCK_PNG);
    });
    const revisions: number[] = [];
    library.listenerAdd(() => revisions.push(library.getRevision()));
    await sync.sync(await new ProjectScanner().scan(fileSystem));
    expect(listedWhenHashing).toEqual([true, true]);
    expect(new Set(revisions).size).toBeGreaterThan(1);
  });
});
