import { Blob as NodeBlob } from 'node:buffer'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { hashBlob } from './hash-blob'

describe('incremental file SHA-256', () => {
  it('matches SHA-256 across chunk boundaries and never reads the entire Blob', async () => {
    const bytes = new Uint8Array(5 * 1024 * 1024 + 17).map((_, i) => i % 251)
    const blob = new NodeBlob([bytes])
    const readSizes: number[] = []
    const sliced = {
      size: blob.size,
      slice: (start: number, end: number) => {
        readSizes.push(end - start)
        return blob.slice(start, end)
      },
    } as Blob
    const progress: number[] = []
    expect(await hashBlob(sliced, (value) => progress.push(value)))
      .toBe(createHash('sha256').update(bytes).digest('hex'))
    expect(Math.max(...readSizes)).toBeLessThanOrEqual(2 * 1024 * 1024)
    expect(progress).toHaveLength(3)
    expect(progress.at(-1)).toBe(1)
  })
})
