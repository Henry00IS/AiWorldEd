import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  createTextureBrowserEntry,
  textureBrowserEntryPath,
  revokeTextureBrowserEntry,
} from '@/texture/library/texture_browser_entry.js';
import { ensureObjectUrlApis } from './utils_object_url_test.js';

describe('texture_browser_entry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should create an entry with a preview object URL from a File', () => {
    ensureObjectUrlApis();
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-preview');
    const file = new File(['pixels'], 'brick_wall.png', { type: 'image/png' });
    const entry = createTextureBrowserEntry(file, 'walls/brick_wall.png');
    expect(createObjectURL).toHaveBeenCalledWith(file);
    expect(entry.id).toBe('walls/brick_wall.png');
    expect(entry.displayName).toBe('brick_wall');
    expect(entry.fileName).toBe('brick_wall.png');
    expect(entry.relativePath).toBe('walls/brick_wall.png');
    expect(entry.previewObjectUrl).toBe('blob:mock-preview');
    expect(entry.mimeType).toBe('image/png');
    expect(entry.byteSize).toBe(file.size);
    expect(entry.sourceFile).toBe(file);
  });

  it('should revoke the preview object URL', () => {
    ensureObjectUrlApis();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:to-revoke');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const file = new File(['x'], 'floor.jpg', { type: 'image/jpeg' });
    const entry = createTextureBrowserEntry(file, 'floor.jpg');
    revokeTextureBrowserEntry(entry);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:to-revoke');
  });

  it('lists project files by their path and embedded textures by their name', () => {
    const file = createTextureBrowserEntry(new File(['x'], 'dirt.png'), 'textures\\decals/dirt.png');
    expect(textureBrowserEntryPath(file)).toBe('textures/decals/dirt.png');
    const rooted = createTextureBrowserEntry(new File(['x'], 'sky.png'), '/sky.png');
    expect(textureBrowserEntryPath(rooted)).toBe('sky.png');
    const embedded = createTextureBrowserEntry(new File(['x'], 'a.png'), `embedded:${'a'.repeat(64)}.png`);
    embedded.displayName = 'cardboard';
    expect(textureBrowserEntryPath(embedded)).toBe('cardboard');
  });
});
