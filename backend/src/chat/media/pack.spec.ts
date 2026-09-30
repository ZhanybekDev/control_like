import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { sha256Of } from './hash';
import { packFile } from './pack';

describe('packFile', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'nod-pack-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('should_store_a_text_document_brotli_packed_and_restorable', async () => {
    const text = Buffer.from('Табель;Иванов;8:00;17:00\n'.repeat(5000), 'utf8');
    const input = join(dir, 'report.csv');
    await writeFile(input, text);

    const packed = await packFile(input, join(dir, 'packed'));

    expect(packed.encoding).toBe('br');
    expect(packed.size).toBe(text.length);
    expect(packed.storedSize).toBeLessThan(text.length / 10);
    const restored = brotliDecompressSync(await readFile(packed.path));
    expect(restored.equals(text)).toBe(true);
  });

  it('should_keep_incompressible_bytes_as_they_are', async () => {
    const input = join(dir, 'archive.zip');
    await writeFile(input, randomBytes(200_000));

    const packed = await packFile(input, join(dir, 'packed'));

    expect(packed).toEqual({
      path: input,
      encoding: null,
      storedSize: 200_000,
      size: 200_000,
    });
  });

  it('should_not_bother_packing_a_tiny_file', async () => {
    const input = join(dir, 'note.txt');
    await writeFile(input, 'aaaa'.repeat(100));

    const packed = await packFile(input, join(dir, 'packed'));

    expect(packed.encoding).toBeNull();
    expect(packed.path).toBe(input);
  });
});

describe('sha256Of', () => {
  it('should_hash_a_file_like_the_whole_buffer_would_hash', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'nod-hash-'));
    try {
      const bytes = randomBytes(3 * 1024 * 1024);
      const path = join(dir, 'blob');
      await writeFile(path, bytes);
      await expect(sha256Of(path)).resolves.toBe(
        createHash('sha256').update(bytes).digest('hex'),
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
