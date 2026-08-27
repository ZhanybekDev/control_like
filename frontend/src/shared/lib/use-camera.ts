import { useCallback, useEffect, useRef, useState } from 'react'

export type CameraState = 'starting' | 'ready' | 'denied' | 'missing'

/** `user` — снять себя, `environment` — снять рабочее место. */
export type CameraFacing = 'user' | 'environment'

const CAPTURE_WIDTH = 1280
const JPEG_QUALITY = 0.8
const FACING_KEY = 'attendance.camera.facing'

interface StreamResult {
  stream: MediaStream | null
  state: CameraState
}

/**
 * Прошлый выбор камеры. Человек, снимающий рабочее место, не должен
 * переключаться каждое утро.
 *
 * Чтение и запись в `try/catch`: в приватном окне обращение к `localStorage`
 * бросает, и съёмка не должна из-за этого ломаться — она важнее памяти о
 * прошлом выборе.
 */
function storedFacing(): CameraFacing {
  try {
    return localStorage.getItem(FACING_KEY) === 'environment'
      ? 'environment'
      : 'user'
  } catch {
    return 'user'
  }
}

function rememberFacing(facing: CameraFacing): void {
  try {
    localStorage.setItem(FACING_KEY, facing)
  } catch {
    // Приватное окно или запрет на хранилище: выбор не запомнится, и это
    // единственное последствие.
  }
}

/** Запрос потока без изменения состояния: состояние меняется уже после await,
 *  иначе синхронный setState внутри эффекта даёт каскад перерисовок. */
async function openStream(facing: CameraFacing): Promise<StreamResult> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return { stream: null, state: 'missing' }
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      // Предпочтение, а не `exact`: с `exact` десктопный Telegram отдаёт
      // OverconstrainedError и камера не открывается вовсе. На устройстве с
      // одной камерой просьба о тыловой просто вернёт единственную.
      video: { facingMode: facing, width: { ideal: CAPTURE_WIDTH } },
    })
    return { stream, state: 'ready' }
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    const missing = name === 'NotFoundError' || name === 'NotReadableError'
    return { stream: null, state: missing ? 'missing' : 'denied' }
  }
}

/**
 * Живой поток с камеры и снимок кадра из него.
 *
 * Это единственный путь, которым изображение попадает в приложение: файловых
 * полей, drag-and-drop и вставки из буфера в проекте нет и быть не должно.
 *
 * Хук лежит в `shared`, потому что нужен обоим входам в отметку — странице
 * Mini App и карточке на Главной. Разметку каждый рисует свою: у Telegram свои
 * переменные оформления, у сайта своя дизайн-система, и один компонент на два
 * случая пришлось бы настраивать классами снаружи.
 *
 * ВАЖНО: поток поднимается при монтировании. На Главной хук нельзя держать в
 * самой карточке — он спрашивал бы разрешение на камеру у каждого, кто просто
 * открыл страницу; там он живёт внутри диалога, который открывают осознанно.
 */
export function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [state, setState] = useState<CameraState>('starting')
  const [facing, setFacing] = useState<CameraFacing>(storedFacing)
  const [canSwitch, setCanSwitch] = useState(false)

  const stop = useCallback(() => {
    // Без остановки треков на iOS индикатор камеры остаётся горящим после ухода
    // с экрана.
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const attach = useCallback((result: StreamResult) => {
    streamRef.current = result.stream
    if (result.stream && videoRef.current) {
      videoRef.current.srcObject = result.stream
      // play() может отклониться на iOS, если элемент ещё не в документе; поток
      // уже назначен, и autoplay+muted его подхватит.
      void videoRef.current.play().catch(() => undefined)
    }
    setState(result.state)
  }, [])

  /**
   * Сколько камер у устройства — узнаём ПОСЛЕ открытия потока.
   *
   * До выдачи разрешения браузер отдаёт обезличенный список и может показать
   * одну запись вместо нескольких. Кнопка смены, показанная по такому счёту,
   * обещала бы то, чего устройство не умеет.
   */
  const detectSwitchable = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const cameras = devices.filter((device) => device.kind === 'videoinput')
      setCanSwitch(cameras.length > 1)
    } catch {
      // Перечисление устройств не обязано работать везде; отсутствие кнопки
      // смены — не поломка съёмки.
      setCanSwitch(false)
    }
  }, [])

  const start = useCallback(
    async (next: CameraFacing) => {
      stop()
      const result = await openStream(next)
      attach(result)
      if (result.state === 'ready') await detectSwitchable()
    },
    [attach, detectSwitchable, stop],
  )

  const switchCamera = useCallback(() => {
    setFacing((current) => {
      const next: CameraFacing = current === 'user' ? 'environment' : 'user'
      rememberFacing(next)
      return next
    })
  }, [])

  // Перезапуск при смене стороны — тем же эффектом, что и первый запуск:
  // отдельная ветка «переключили» повторяла бы его целиком.
  useEffect(() => {
    let cancelled = false
    const run = async () => {
      const result = await openStream(facing)
      if (cancelled) {
        result.stream?.getTracks().forEach((track) => track.stop())
        return
      }
      attach(result)
      if (result.state === 'ready') await detectSwitchable()
    }
    void run()
    return () => {
      cancelled = true
      stop()
    }
  }, [attach, detectSwitchable, facing, stop])

  useEffect(() => {
    const onVisibilityChange = () => {
      // Свёрнутое приложение отпускает камеру, развёрнутое забирает обратно:
      // иначе на возврате сотрудник видит замерший кадр и не понимает, что
      // нажимать.
      if (document.hidden) stop()
      else void start(facing)
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [facing, start, stop])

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

  return {
    videoRef,
    state,
    facing,
    canSwitch,
    switchCamera,
    start,
    stop,
    grabFrame,
  }
}
