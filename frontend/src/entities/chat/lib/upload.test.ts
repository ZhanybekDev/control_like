import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttachmentView } from '../model/types'
import { chatApi } from '../api/chat-api'
import { hashFile } from './hash-file'
import { UploadCancelled, uploadFile } from './upload'

vi.mock('./hash-file', () => ({ hashFile: vi.fn() }))
vi.mock('../api/chat-api', () => ({ chatApi: {
  startUpload: vi.fn(), completeUpload: vi.fn(), cancelUpload: vi.fn().mockResolvedValue(undefined),
} }))

const hash = 'a'.repeat(64)
const view = { id: 'ready-id', status: 'ready' } as AttachmentView

describe('hash preflight', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.unstubAllGlobals())

  it('uploads the exact Blob parts on a miss and completes the existing protocol', async () => {
    const sent: Blob[] = []
    class Xhr {
      status = 204
      withCredentials = false
      upload = {}
      onload?: () => void
      open = vi.fn()
      setRequestHeader = vi.fn()
      abort = vi.fn()
      send(body: Blob) {
        expect(this.withCredentials).toBe(true)
        sent.push(body)
        queueMicrotask(() => this.onload?.())
      }
    }
    vi.stubGlobal('XMLHttpRequest', Xhr)
    vi.mocked(hashFile).mockResolvedValueOnce(hash)
    vi.mocked(chatApi.startUpload).mockResolvedValueOnce({
      status: 'need_upload', id: 'new', partSize: 2, partCount: 2,
    })
    vi.mocked(chatApi.completeUpload).mockResolvedValueOnce(view)
    const phases: string[] = []
    expect(await uploadFile(new Blob(['abc']), 'a.txt', 'file', { onPhase: (phase) => phases.push(phase) })).toBe(view)
    expect(phases).toEqual(['hashing', 'uploading'])
    expect(sent.map((blob) => blob.size)).toEqual([2, 1])
    expect(chatApi.completeUpload).toHaveBeenCalledWith('new')
  })

  it('waits for the hash and reuses an accessible file without uploading bytes', async () => {
    let finish!: (value: string) => void
    vi.mocked(hashFile).mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    vi.mocked(chatApi.startUpload).mockResolvedValueOnce({ status: 'attached', attachment: view })
    const started = vi.fn()
    const blob = new Blob(['abc'], { type: 'text/plain' })
    const result = uploadFile(blob, 'other-name.txt', 'file', { onStarted: started })
    expect(chatApi.startUpload).not.toHaveBeenCalled()
    finish(hash)
    expect(await result).toBe(view)
    expect(chatApi.startUpload).toHaveBeenCalledWith(expect.objectContaining({
      sourceSha256: hash, size: 3, name: 'other-name.txt', as: 'file', uploadId: expect.any(String),
    }))
    expect(started).toHaveBeenCalledWith('ready-id')
    expect(chatApi.completeUpload).not.toHaveBeenCalled()
  })

  it('reports a hashing error without attempting an upload', async () => {
    vi.mocked(hashFile).mockRejectedValueOnce(new Error('worker failed'))
    await expect(uploadFile(new Blob(['abc']), 'a', 'file')).rejects.toMatchObject({ reason: 'hash' })
    expect(chatApi.startUpload).not.toHaveBeenCalled()
  })

  it('does not create a server draft when cancelled while hashing', async () => {
    const controller = new AbortController()
    vi.mocked(hashFile).mockImplementationOnce(async () => { controller.abort(); return hash })
    await expect(uploadFile(new Blob(['abc']), 'a', 'file', { signal: controller.signal }))
      .rejects.toBeInstanceOf(UploadCancelled)
    expect(chatApi.startUpload).not.toHaveBeenCalled()
  })

  it('cleans up a reused attachment when cancelled during the preflight request', async () => {
    const controller = new AbortController()
    vi.mocked(hashFile).mockResolvedValueOnce(hash)
    vi.mocked(chatApi.startUpload).mockImplementationOnce(async () => {
      controller.abort()
      return { status: 'attached', attachment: view }
    })
    await expect(uploadFile(new Blob(['abc']), 'a', 'file', { signal: controller.signal }))
      .rejects.toBeInstanceOf(UploadCancelled)
    expect(chatApi.cancelUpload).toHaveBeenCalledWith('ready-id')
  })
})
