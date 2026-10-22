import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiDeleteOnPageExit } from '@/shared/api'
import { compressImageForChat, convertHeicToJpeg, isHeic } from '@/shared/lib'
import { chatApi } from '../api/chat-api'
import type { AttachmentView, UploadAs } from '../model/types'
import { UploadCancelled, UploadFailed, uploadFile } from './upload'

export type PendingStatus = 'hashing' | 'uploading' | 'ready' | 'failed'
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

/**
 * Что черновик держит на сервере. Живёт в ref, а не в состоянии: удалять
 * брошенное приходится из очистки эффекта и из `pagehide`, где состояние
 * рендера уже устарело.
 */
interface ServerDraft {
  /** id загрузки на сервере; null — сервер её ещё не завёл. */
  id: string | null
  /** Файл докачан: отмена загрузки его уже не уберёт, нужен DELETE. */
  complete: boolean
  /** Уходит в сообщение прямо сейчас — удалять нельзя. */
  held: boolean
  controller: AbortController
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

/**
 * Неотправленная загрузка на сервере не нужна. Не дошла отмена — её уберёт
 * серверная уборка брошенных вложений (через сутки), поэтому отказ здесь не
 * показывается: человек файл уже убрал, и сделать с ошибкой ему нечего.
 */
function discardOnServer(id: string): void {
  chatApi.cancelUpload(id).catch(() => undefined)
}

let nextKey = 0

/**
 * Черновик вложений composer'а: каждое загружается сразу, как только выбрано,
 * — к моменту «Отправить» файл уже на сервере, и отправка мгновенная.
 *
 * Передумал — файл на сервере не остаётся: убранный крестиком, брошенный при
 * уходе из треда или при закрытии страницы черновик удаляется сразу, а не
 * ждёт суточной уборки.
 */
export function usePendingUploads() {
  const { t } = useTranslation()
  const [items, setItems] = useState<PendingUpload[]>([])
  const drafts = useRef(new Map<string, ServerDraft>())
  const previews = useRef(new Map<string, string>())

  const patch = useCallback((key: string, change: Partial<PendingUpload>) => {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...change } : item)),
    )
  }, [])

  const dropPreview = useCallback((key: string) => {
    const preview = previews.current.get(key)
    if (preview) {
      URL.revokeObjectURL(preview)
      previews.current.delete(key)
    }
  }, [])

  // Недокачанную загрузку обрывает отмена (и `uploadFile` сам просит сервер её
  // забыть); докачанную можно только удалить.
  const discard = useCallback((draft: ServerDraft) => {
    draft.controller.abort()
    if (draft.complete && draft.id !== null) discardOnServer(draft.id)
  }, [])

  // Ушёл из треда или закрыл диалог — неотправленное здесь больше никто не
  // отправит.
  useEffect(() => {
    const pending = drafts.current
    const urls = previews.current
    return () => {
      pending.forEach((draft) => {
        if (!draft.held) discard(draft)
      })
      pending.clear()
      urls.forEach((url) => URL.revokeObjectURL(url))
      urls.clear()
    }
  }, [discard])

  // Закрыл вкладку. Обычный запрос браузер здесь уже обрывает — нужен
  // keepalive. `visibilitychange` не годится: он срабатывает и когда вкладку
  // просто свернули, а к свёрнутой возвращаются и отправляют.
  useEffect(() => {
    const onPageHide = () => {
      const left: string[] = []
      drafts.current.forEach((draft, key) => {
        if (draft.held) return
        draft.controller.abort()
        if (draft.id !== null) apiDeleteOnPageExit(`/chat/uploads/${draft.id}`)
        left.push(key)
      })
      if (left.length === 0) return
      // Страницу могут вернуть из кэша вкладок — плашки удалённых файлов на
      // ней остаться не должны.
      for (const key of left) {
        drafts.current.delete(key)
        dropPreview(key)
      }
      setItems((current) => current.filter((item) => !left.includes(item.key)))
    }
    window.addEventListener('pagehide', onPageHide)
    return () => window.removeEventListener('pagehide', onPageHide)
  }, [dropPreview])

  const upload = useCallback(
    async (key: string, original: File, as: UploadAs, draft: ServerDraft) => {
      const { signal } = draft.controller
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
          onPhase: (status) => patch(key, { status, progress: 0 }),
          onStarted: (id) => {
            draft.id = id
          },
          onProgress: (fraction) => patch(key, { progress: fraction }),
        })
        // Убрали, пока сервер подтверждал загрузку: подтверждение отмену не
        // слушает, и файл докачался уже никому не нужным.
        if (signal.aborted) {
          discardOnServer(attachment.id)
          return
        }
        draft.complete = true
        patch(key, { status: 'ready', progress: 1, attachment })
      } catch (error) {
        if (error instanceof UploadCancelled) return
        // Не удалась — сервер о ней уже забыл (`uploadFile` отменяет сам).
        drafts.current.delete(key)
        patch(key, {
          status: 'failed',
          error:
            error instanceof UploadFailed && error.reason === 'hash'
              ? t('chat.composer.hashFailed')
              : error instanceof UploadFailed && error.reason === 'server'
                ? error.message
                : null,
        })
      }
    },
    [patch, t],
  )

  const add = useCallback(
    (files: File[], as?: UploadAs) => {
      for (const file of files) {
        const mode = as ?? (isMedia(file) ? 'media' : 'file')
        const key = `upload-${(nextKey += 1)}`
        const shape = shapeOf(file, mode)
        const draft: ServerDraft = {
          id: null,
          complete: false,
          held: false,
          controller: new AbortController(),
        }
        drafts.current.set(key, draft)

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
            status: 'hashing',
            attachment: null,
            error: null,
          },
        ])
        void upload(key, file, mode, draft)
      }
    },
    [upload],
  )

  /** Передумал: файл уходит и из черновика, и с сервера. */
  const remove = useCallback(
    (key: string) => {
      const draft = drafts.current.get(key)
      drafts.current.delete(key)
      if (draft && !draft.held) discard(draft)
      dropPreview(key)
      setItems((current) => current.filter((item) => item.key !== key))
    },
    [discard, dropPreview],
  )

  /**
   * Вложения уходят в сообщение: пока идёт отправка, ни уход из треда, ни
   * закрытие страницы их не удаляют — иначе сообщение ушло бы без файла или
   * не ушло вовсе.
   */
  const hold = useCallback((keys: string[]) => {
    for (const key of keys) {
      const draft = drafts.current.get(key)
      if (draft) draft.held = true
    }
  }, [])

  /** Отправка не удалась — вложения снова обычный черновик. */
  const release = useCallback((keys: string[]) => {
    for (const key of keys) {
      const draft = drafts.current.get(key)
      if (draft) draft.held = false
    }
  }, [])

  /** Отправленные уходят из черновика без отмены загрузки — они уже в сообщении. */
  const take = useCallback(
    (keys: string[]) => {
      for (const key of keys) {
        drafts.current.delete(key)
        dropPreview(key)
      }
      setItems((current) => current.filter((item) => !keys.includes(item.key)))
    },
    [dropPreview],
  )

  return {
    items,
    add,
    remove,
    hold,
    release,
    take,
    busy: items.some((item) => item.status === 'uploading' || item.status === 'hashing'),
    ready: items.filter((item) => item.status === 'ready'),
  }
}

export type PendingUploads = ReturnType<typeof usePendingUploads>
