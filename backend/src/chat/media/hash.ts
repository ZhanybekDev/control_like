import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

/** SHA-256 файла, потоком: видео на 200 МБ целиком в память не читается. */
export async function sha256Of(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}
