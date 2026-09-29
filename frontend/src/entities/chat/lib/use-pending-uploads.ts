import { useCallback, useEffect, useRef, useState } from 'react'
import { compressImageForChat, convertHeicToJpeg, isHeic } from '@/shared/lib'
import type { AttachmentView, UploadAs } from '../model/types'
import { UploadCancelled, UploadFailed, uploadFile } from './upload'

export type PendingStatus = 'uploading' | 'ready' | 'failed'
export type PendingShape = 'image' | 'video' | 'file'

export interface PendingUpload {
  key: string
  name: string
  shape: PendingShape
  previewUrl: string | null
  progress: number
  status: PendingStatus
  attachment: AttachmentView | null
  /** Причина от сервера; null при обрыве связи — текст даёт интерфейс. */
  error: string | null
}

function isMedia(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    file.type.startsWith('video/') ||
    isHeic(file)
  )
}

function shapeOf(file: File, as: UploadAs): PendingShape {
  if (as !== 'media') return 'file'
  return file.type.startsWith('video/') ? 'video' : 'image'
}

let nextKey = 0

/**
 * Черновик вложений composer'а: каждое загружается сразу, как только выбрано,
 * — к моменту «Отправить» файл уже на сервере, и отправка мгновенная.
 */
export function usePendingUploads() {
  const [items, setItems] = useState<PendingUpload[]>([])
  const controllers = useRef(new Map<string, AbortController>())
  const previews = useRef(new Map<string, string>())

  const patch = useCallback((key: string, change: Partial<PendingUpload>) => {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...change } : item)),
    )
  }, [])

  const forget = useCallback((key: string) => {
    controllers.current.get(key)?.abort()
    controllers.current.delete(key)
    const preview = previews.current.get(key)
    if (preview) {
      URL.revokeObjectURL(preview)
      previews.current.delete(key)
    }
  }, [])

  useEffect(() => {
    const pending = controllers.current
    const urls = previews.current
    return () => {
      pending.forEach((controller) => controller.abort())
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  const upload = useCallback(
    async (key: string, original: File, as: UploadAs, signal: AbortSignal) => {
      try {
        const decoded = as === 'media' && isHeic(original)
          ? await convertHeicToJpeg(original)
          : original
        const file = as === 'media' && shapeOf(decoded, as) === 'image'
          ? await compressImageForChat(decoded).catch((error: unknown) => {
              // Браузер картинку не прочитал — её проверит сервер и скажет,
              // что с файлом не так, а не «нет связи».
              if (error instanceof DOMException) return decoded
              throw error
            })
          : decoded
        const attachment = await uploadFile(file, file.name || 'file', as, {
          signal,
          onProgress: (fraction) => patch(key, { progress: fraction }),
        })
        controllers.current.delete(key)
        patch(key, { status: 'ready', progress: 1, attachment })
      } catch (error) {
        controllers.current.delete(key)
        if (error instanceof UploadCancelled) return
        patch(key, {
          status: 'failed',
          error:
            error instanceof UploadFailed && error.reason === 'server'
              ? error.message
              : null,
        })
      }
    },
    [patch],
  )

  const add = useCallback(
    (files: File[], as?: UploadAs) => {
      for (const file of files) {
        const mode = as ?? (isMedia(file) ? 'media' : 'file')
        const key = `upload-${(nextKey += 1)}`
        const shape = shapeOf(file, mode)
        const controller = new AbortController()
        controllers.current.set(key, controller)

        let previewUrl: string | null = null
        if (shape === 'image' && !isHeic(file)) {
          previewUrl = URL.createObjectURL(file)
          previews.current.set(key, previewUrl)
        }
        setItems((current) => [
          ...current,
          {
            key,
            name: file.name || 'file',
            shape,
            previewUrl,
            progress: 0,
            status: 'uploading',
            attachment: null,
            error: null,
          },
        ])
        void upload(key, file, mode, controller.signal)
      }
    },
    [upload],
  )

  const remove = useCallback(
    (key: string) => {
      forget(key)
      setItems((current) => current.filter((item) => item.key !== key))
    },
    [forget],
  )

  /** Отправленные уходят из черновика без отмены загрузки — они уже в сообщении. */
  const take = useCallback((keys: string[]) => {
    for (const key of keys) {
      const preview = previews.current.get(key)
      if (preview) URL.revokeObjectURL(preview)
      previews.current.delete(key)
      controllers.current.delete(key)
    }
    setItems((current) => current.filter((item) => !keys.includes(item.key)))
  }, [])

  return {
    items,
    add,
    remove,
    take,
    busy: items.some((item) => item.status === 'uploading'),
    ready: items.filter((item) => item.status === 'ready'),
  }
}

export type PendingUploads = ReturnType<typeof usePendingUploads>
