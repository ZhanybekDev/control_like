import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'

const CHUNK_BYTES = 2 * 1024 * 1024

/** Хеш тех же байтов, которые uploadFile отправит частями; память ограничена чанком. */
export async function hashBlob(blob: Blob, onProgress: (fraction: number) => void): Promise<string> {
  const hash = sha256.create()
  try {
    for (let offset = 0; offset < blob.size; offset += CHUNK_BYTES) {
      hash.update(new Uint8Array(await blob.slice(offset, offset + CHUNK_BYTES).arrayBuffer()))
      onProgress(Math.min(1, (offset + CHUNK_BYTES) / blob.size))
    }
    return bytesToHex(hash.digest())
  } finally {
    hash.destroy()
  }
}
