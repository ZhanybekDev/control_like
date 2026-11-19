import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CAMERA_CONSTRAINTS,
  RECORDER_MIME_CANDIDATES,
  RECORDER_TIMESLICE_MS,
  VIDEO_BITS_PER_SECOND,
} from '../model/constants'

// Счётчик секунд на экране обновляется чаще секунды, чтобы цифра не
// запаздывала относительно автостопа.
const TICK_MS = 250

export type RecorderPhase = 'idle' | 'opening' | 'ready' | 'recording' | 'recorded' | 'failed'

/**
 * Почему камера или запись не работают:
 * - `unsupported` — браузер не умеет камеру или запись (или страница не по https);
 * - `denied` — человек или браузер запретили камеру;
 * - `notFound` — камеры нет;
 * - `busy` — камеру держит другое приложение;
 * - `recorder` — запись оборвалась на ходу;
 * - `unknown` — другая ошибка; её текст показывается как есть.
 */
export type CameraFailure = 'unsupported' | 'denied' | 'notFound' | 'busy' | 'recorder' | 'unknown'

/** Снятый ролик и адрес для его просмотра в диалоге. */
export interface Recording {
  blob: Blob
  url: string
}

export interface CameraFailureState {
  kind: CameraFailure
  message: string | null
}

/** Первый контейнер, который браузер умеет писать; `null` — ни одного. */
export function pickRecorderMime(isTypeSupported: (type: string) => boolean): string | null {
  return RECORDER_MIME_CANDIDATES.find((type) => isTypeSupported(type)) ?? null
}

function failureOf(error: unknown): CameraFailureState {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return { kind: 'denied', message: null }
      case 'NotFoundError':
      case 'OverconstrainedError':
        return { kind: 'notFound', message: null }
      case 'NotReadableError':
      case 'AbortError':
        return { kind: 'busy', message: null }
    }
  }
  return { kind: 'unknown', message: error instanceof Error ? error.message : String(error) }
}

function stopTracks(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop())
}

/**
 * Камера и запись ролика до `maxDurationMs` с автостопом.
 *
 * Автостоп держится не на одном таймере: браузер придерживает таймеры во
 * вкладке в фоне, и ролик вышел бы длиннее, чем принимает сервер. Длина
 * сверяется по `performance.now()` на каждом куске данных (раз в секунду), а
 * свёрнутая вкладка останавливает запись сразу — снятое остаётся, его можно
 * отправить или переснять.
 *
 * Камера держится только пока нужна: предпросмотр и сама запись. Как только
 * запись остановлена — и при `release()`, и при размонтировании — треки
 * гасятся, и индикатор камеры у человека выключается.
 *
 * Поток для предпросмотра отдаётся `attachPreview` — callback-ref на `<video>`:
 * элемент появляется на экране позже, чем поток, и наоборот.
 */
export function useCameraRecorder({ maxDurationMs }: { maxDurationMs: number }) {
  const [phase, setPhase] = useState<RecorderPhase>('idle')
  const [failure, setFailure] = useState<CameraFailureState | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [recording, setRecording] = useState<Recording | null>(null)
  const [elapsedMs, setElapsedMs] = useState(0)

  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const tickRef = useRef<number | null>(null)
  const autostopRef = useRef<number | null>(null)
  // Поколение камеры: `getUserMedia` может ответить уже после закрытия
  // диалога или повторного открытия, и такой запоздалый поток надо сразу
  // погасить, а не показать.
  const generationRef = useRef(0)
  // Адрес просмотра снятого ролика живёт, пока живёт ролик: отзывается при
  // переснятии, закрытии и размонтировании, иначе каждый дубль держал бы
  // мегабайты в памяти вкладки.
  const recordingUrlRef = useRef<string | null>(null)
  // Открыть камеру после размонтирования нельзя: погасить её было бы уже
  // некому, и индикатор камеры горел бы до закрытия вкладки.
  const mountedRef = useRef(false)

  const clearTimers = useCallback(() => {
    if (tickRef.current !== null) window.clearInterval(tickRef.current)
    if (autostopRef.current !== null) window.clearTimeout(autostopRef.current)
    tickRef.current = null
    autostopRef.current = null
  }, [])

  const release = useCallback(() => {
    generationRef.current += 1
    clearTimers()
    const recorder = recorderRef.current
    recorderRef.current = null
    if (recorder && recorder.state !== 'inactive') {
      // Запись, брошенная на ходу, никому не нужна: обработчики снимаются до
      // остановки, чтобы она не превратилась в «снятый ролик».
      recorder.ondataavailable = null
      recorder.onstop = null
      recorder.onerror = null
      recorder.stop()
    }
    stopTracks(streamRef.current)
    streamRef.current = null
    setStream(null)
    if (recordingUrlRef.current !== null) URL.revokeObjectURL(recordingUrlRef.current)
    recordingUrlRef.current = null
    setRecording(null)
    setPhase('idle')
  }, [clearTimers])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      release()
    }
  }, [release])

  const open = useCallback(async () => {
    if (!mountedRef.current) return
    release()
    const generation = generationRef.current
    setElapsedMs(0)
    setFailure(null)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setFailure({ kind: 'unsupported', message: null })
      setPhase('failed')
      return
    }
    setPhase('opening')
    try {
      const media = await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS)
      if (generation !== generationRef.current) {
        stopTracks(media)
        return
      }
      streamRef.current = media
      setStream(media)
      setPhase('ready')
    } catch (error) {
      if (generation !== generationRef.current) return
      setFailure(failureOf(error))
      setPhase('failed')
    }
  }, [release])

  const stop = useCallback(() => {
    const recorder = recorderRef.current
    if (recorder && recorder.state === 'recording') recorder.stop()
  }, [])

  useEffect(() => {
    const stopWhenHidden = () => {
      if (document.visibilityState === 'hidden') stop()
    }
    document.addEventListener('visibilitychange', stopWhenHidden)
    return () => document.removeEventListener('visibilitychange', stopWhenHidden)
  }, [stop])

  /**
   * Начать запись. `false` — камера уже не открыта (её закрыли, пока шёл
   * запрос перед записью): начинать нечего, и это не ошибка.
   */
  const start = useCallback((): boolean => {
    const media = streamRef.current
    if (!media) return false
    const mimeType = pickRecorderMime((type) => MediaRecorder.isTypeSupported(type))
    if (mimeType === null) {
      release()
      setFailure({ kind: 'unsupported', message: null })
      setPhase('failed')
      return false
    }

    const chunks: Blob[] = []
    let begun = 0
    try {
      const recorder = new MediaRecorder(media, {
        mimeType,
        videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
      })
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
        if (performance.now() - begun >= maxDurationMs) stop()
      }
      recorder.onstop = () => {
        clearTimers()
        recorderRef.current = null
        stopTracks(streamRef.current)
        streamRef.current = null
        setStream(null)
        // Фактический контейнер — у самого рекордера: браузер вправе уточнить
        // запрошенный тип.
        const blob = new Blob(chunks, { type: recorder.mimeType || mimeType })
        const url = URL.createObjectURL(blob)
        recordingUrlRef.current = url
        setRecording({ blob, url })
        setPhase('recorded')
      }
      recorder.onerror = (event) => {
        release()
        const error = (event as Event & { error?: unknown }).error
        setFailure({
          kind: 'recorder',
          message: error instanceof Error ? error.message : null,
        })
        setPhase('failed')
      }
      recorderRef.current = recorder
      recorder.start(RECORDER_TIMESLICE_MS)
      begun = performance.now()
    } catch (error) {
      // Конструктор и `start()` бросают синхронно: тип, который браузер всё же
      // не взял, или камера, отвалившаяся между предпросмотром и записью.
      release()
      setFailure({ kind: 'recorder', message: error instanceof Error ? error.message : String(error) })
      setPhase('failed')
      return false
    }

    setElapsedMs(0)
    setPhase('recording')
    tickRef.current = window.setInterval(() => {
      setElapsedMs(Math.min(maxDurationMs, performance.now() - begun))
    }, TICK_MS)
    autostopRef.current = window.setTimeout(() => {
      setElapsedMs(maxDurationMs)
      stop()
    }, maxDurationMs)
    return true
  }, [clearTimers, maxDurationMs, release, stop])

  const attachPreview = useCallback(
    (element: HTMLVideoElement | null) => {
      if (element) element.srcObject = stream
    },
    [stream],
  )

  return {
    phase,
    failure,
    recording,
    elapsedMs,
    attachPreview,
    open,
    start,
    stop,
    release,
  }
}

export type CameraRecorder = ReturnType<typeof useCameraRecorder>
