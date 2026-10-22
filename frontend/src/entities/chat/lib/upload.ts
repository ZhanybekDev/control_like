import { ApiError, apiUrl } from '@/shared/api'
import { uuidV4 } from '@/shared/lib/uuid'
import { hashFile } from './hash-file'
import { chatApi } from '../api/chat-api'
import type { AttachmentView, UploadAs } from '../model/types'

// Три части в полёте: быстрее одной, но не забивают канал офиса целиком.
const PARALLEL_PARTS = 3
// Обрыв связи на одной части не должен ронять загрузку 200 МБ целиком.
const PART_ATTEMPTS = 3
const RETRY_DELAY_MS = 1000

export class UploadCancelled extends Error {
  constructor() {
    super('upload cancelled')
    this.name = 'UploadCancelled'
  }
}

/**
 * Загрузка не удалась. `message` — причина от сервера, если он её назвал;
 * без неё (`network`) это обрыв связи, и формулировку подставляет интерфейс.
 */
export class UploadFailed extends Error {
  readonly reason: 'network' | 'server' | 'hash'

  constructor(reason: 'network' | 'server' | 'hash', message: string) {
    super(message)
    this.name = 'UploadFailed'
    this.reason = reason
  }
}

interface UploadOptions {
  onPhase?: (phase: 'hashing' | 'uploading') => void
  onProgress?: (fraction: number) => void
  /** Сервер завёл загрузку — её id нужен, чтобы убрать её, если страницу закроют. */
  onStarted?: (id: string) => void
  signal?: AbortSignal
}

function serverMessage(xhr: XMLHttpRequest): string {
  try {
    const body = JSON.parse(xhr.responseText) as { message?: unknown }
    if (typeof body.message === 'string') return body.message
  } catch {
    // Тело не JSON (прокси отдал HTML-страницу ошибки) — назовём код ответа.
  }
  return `HTTP ${xhr.status}`
}

function putPart(
  url: string,
  body: Blob,
  onLoaded: (bytes: number) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.withCredentials = true
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.upload.onprogress = (event) => onLoaded(event.loaded)
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else reject(new UploadFailed(xhr.status >= 500 ? 'network' : 'server', serverMessage(xhr)))
    }
    xhr.onerror = () => reject(new UploadFailed('network', 'network error'))
    xhr.onabort = () => reject(new UploadCancelled())
    const abort = () => xhr.abort()
    if (signal.aborted) {
      reject(new UploadCancelled())
      return
    }
    signal.addEventListener('abort', abort, { once: true })
    xhr.send(body)
  })
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Файл уходит частями того размера, что назвал сервер (Cloudflare режет тело
 * запроса на ~100 МБ). Прогресс — по байтам всех частей вместе. Отмена
 * обрывает текущие запросы и просит сервер забыть загрузку.
 */
export async function uploadFile(
  file: Blob,
  name: string,
  as: UploadAs,
  options: UploadOptions = {},
): Promise<AttachmentView> {
  const signal = options.signal ?? new AbortController().signal
  let ticket
  let hashing = true
  try {
    options.onPhase?.('hashing')
    const sourceSha256 = await hashFile(file, signal, options.onProgress)
    if (signal.aborted) throw new UploadCancelled()
    hashing = false
    ticket = await chatApi.startUpload({
      uploadId: uuidV4(),
      sourceSha256,
      as,
      name,
      size: file.size,
      mime: file.type || 'application/octet-stream',
    })
  } catch (error) {
    if (signal.aborted) throw new UploadCancelled()
    if (hashing) throw new UploadFailed('hash', error instanceof Error ? error.message : String(error))
    throw toUploadFailed(error)
  }
  if (ticket.status === 'attached') {
    options.onStarted?.(ticket.attachment.id)
    if (signal.aborted) {
      void chatApi.cancelUpload(ticket.attachment.id).catch(() => undefined)
      throw new UploadCancelled()
    }
    return ticket.attachment
  }
  options.onPhase?.('uploading')
  options.onProgress?.(0)
  const { id, partSize, partCount } = ticket
  options.onStarted?.(id)
  const loaded = new Array<number>(partCount).fill(0)
  const report = () =>
    options.onProgress?.(
      Math.min(1, loaded.reduce((sum, bytes) => sum + bytes, 0) / file.size),
    )

  const queue = Array.from({ length: partCount }, (_, index) => index + 1)
  const sendPart = async (part: number) => {
    const body = file.slice((part - 1) * partSize, part * partSize)
    for (let attempt = 1; ; attempt += 1) {
      try {
        await putPart(
          apiUrl(`/chat/uploads/${id}/parts/${part}`),
          body,
          (bytes) => {
            loaded[part - 1] = bytes
            report()
          },
          signal,
        )
        loaded[part - 1] = body.size
        report()
        return
      } catch (error) {
        const retriable =
          error instanceof UploadFailed && error.reason === 'network'
        if (!retriable || attempt >= PART_ATTEMPTS) throw error
        loaded[part - 1] = 0
        await wait(RETRY_DELAY_MS * attempt)
      }
    }
  }
  const worker = async () => {
    for (let part = queue.shift(); part !== undefined; part = queue.shift()) {
      await sendPart(part)
    }
  }

  try {
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL_PARTS, partCount) }, worker),
    )
    return await chatApi.completeUpload(id)
  } catch (error) {
    // Недокачанная загрузка на сервере не нужна. Если и отмена не дошла —
    // её уберёт серверная уборка брошенных вложений (через сутки).
    void chatApi.cancelUpload(id).catch(() => undefined)
    if (error instanceof UploadCancelled) throw error
    throw toUploadFailed(error)
  }
}

function toUploadFailed(error: unknown): Error {
  if (error instanceof UploadFailed || error instanceof UploadCancelled) {
    return error
  }
  if (error instanceof ApiError) return new UploadFailed('server', error.message)
  return new UploadFailed('network', error instanceof Error ? error.message : String(error))
}
