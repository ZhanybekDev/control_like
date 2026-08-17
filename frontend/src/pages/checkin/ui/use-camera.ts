import { useCallback, useEffect, useRef, useState } from 'react'

export type CameraState = 'starting' | 'ready' | 'denied' | 'missing'

const CAPTURE_WIDTH = 1280
const JPEG_QUALITY = 0.8

interface StreamResult {
  stream: MediaStream | null
  state: CameraState
}

/** Запрос потока без изменения состояния: состояние меняется уже после await, иначе
 *  синхронный setState внутри эффекта даёт каскад перерисовок. */
async function openStream(): Promise<StreamResult> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return { stream: null, state: 'missing' }
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      // Предпочтение, а не `exact`: с `exact` десктопный Telegram отдаёт
      // OverconstrainedError и камера не открывается вовсе.
      video: { facingMode: 'user', width: { ideal: CAPTURE_WIDTH } },
    })
    return { stream, state: 'ready' }
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    const missing = name === 'NotFoundError' || name === 'NotReadableError'
    return { stream: null, state: missing ? 'missing' : 'denied' }
  }
}

/**
 * Живой поток с фронтальной камеры и снимок кадра из него.
 *
 * Это единственный путь, которым изображение попадает в приложение: файловых полей,
 * drag-and-drop и вставки из буфера в проекте нет и быть не должно.
 */
export function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [state, setState] = useState<CameraState>('starting')

  const stop = useCallback(() => {
    // Без остановки треков на iOS индикатор камеры остаётся горящим после ухода с экрана.
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const attach = useCallback((result: StreamResult) => {
    streamRef.current = result.stream
    if (result.stream && videoRef.current) {
      videoRef.current.srcObject = result.stream
      // play() может отклониться на iOS, если элемент ещё не в документе; поток уже
      // назначен, и autoplay+muted его подхватит.
      void videoRef.current.play().catch(() => undefined)
    }
    setState(result.state)
  }, [])

  const start = useCallback(async () => {
    stop()
    attach(await openStream())
  }, [attach, stop])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      const result = await openStream()
      if (cancelled) {
        result.stream?.getTracks().forEach((track) => track.stop())
        return
      }
      attach(result)
    }
    void run()
    return () => {
      cancelled = true
      stop()
    }
  }, [attach, stop])

  useEffect(() => {
    const onVisibilityChange = () => {
      // Свёрнутое приложение отпускает камеру, развёрнутое забирает обратно: иначе на
      // возврате сотрудник видит замерший кадр и не понимает, что нажимать.
      if (document.hidden) stop()
      else void start()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [start, stop])

  const grabFrame = useCallback(async (): Promise<Blob | null> => {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return null

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(video, 0, 0, canvas.width, canvas.height)

    return new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
    })
  }, [])

  return { videoRef, state, start, stop, grabFrame }
}
