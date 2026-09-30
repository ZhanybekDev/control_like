import { createReadStream, createWriteStream } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { brotliCompress, constants, createBrotliCompress } from 'node:zlib';
import type { StoredEncoding } from '../entities/chat-file.entity';

const brotli = promisify(brotliCompress);

// Сжимать стоит, только если это заметно, иначе браузер распаковывает
// ради пары процентов.
const WORTH_RATIO = 0.9;
// Крошечный файл сжатие не уменьшит.
const MIN_PACKABLE_BYTES = 1024;
// Начало файла — быстрая проба: архив, PDF или фото Brotli не ужмёт, и гнать
// через него все 200 МБ незачем.
const SAMPLE_BYTES = 1024 * 1024;
const SAMPLE_QUALITY = 5;
// 11 даёт ещё несколько процентов, но на 200 МБ работает десятки минут.
const BROTLI_QUALITY = 9;
// Окно 16 МБ — предел, который принимает браузер в `Content-Encoding: br`.
const BROTLI_WINDOW_BITS = 24;

export interface PackedFile {
  path: string;
  encoding: StoredEncoding | null;
  storedSize: number;
  size: number;
}

/**
 * Документ для хранения: сжатый Brotli, если это заметно экономит, иначе
 * как есть. Сжатый отдаётся с `Content-Encoding: br`, и разжимает его уже
 * браузер: экономятся и диск, и трафик.
 */
export async function packFile(
  input: string,
  output: string,
): Promise<PackedFile> {
  const size = (await stat(input)).size;
  const asIs: PackedFile = {
    path: input,
    encoding: null,
    storedSize: size,
    size,
  };
  if (size < MIN_PACKABLE_BYTES || !(await sampleShrinks(input, size))) {
    return asIs;
  }

  await pipeline(
    createReadStream(input),
    createBrotliCompress({
      params: {
        [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
        [constants.BROTLI_PARAM_LGWIN]: BROTLI_WINDOW_BITS,
        [constants.BROTLI_PARAM_SIZE_HINT]: size,
      },
    }),
    createWriteStream(output),
  );
  const storedSize = (await stat(output)).size;
  if (storedSize > size * WORTH_RATIO) return asIs;
  return { path: output, encoding: 'br', storedSize, size };
}

async function sampleShrinks(path: string, size: number): Promise<boolean> {
  const handle = await open(path, 'r');
  try {
    const sample = Buffer.alloc(Math.min(size, SAMPLE_BYTES));
    const { bytesRead } = await handle.read(sample, 0, sample.length, 0);
    const packed = await brotli(sample.subarray(0, bytesRead), {
      params: { [constants.BROTLI_PARAM_QUALITY]: SAMPLE_QUALITY },
    });
    return packed.length <= bytesRead * WORTH_RATIO;
  } finally {
    await handle.close();
  }
}
