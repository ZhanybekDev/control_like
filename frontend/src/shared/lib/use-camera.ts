import { useCallback, useEffect, useRef, useState } from 'react'

/** `idle` — поток не поднимали или уже погасили. */
export type CameraState = 'idle' | 'ready' | 'denied' | 'missing'

/** `user` — снять себя, `environment` — снять рабочее место. */
export type CameraFacing = 'user' | 'environment'

const CAPTURE_WIDTH = 1280
const JPEG_QUALITY = 0.8
const FACING_KEY = 'attendance.camera.facing'

/**
 * Запустить воспроизведение, чем бы `play()` ни ответил.
 *
 * По спецификации он ВОЗВРАЩАЕТ промис, но не везде: jsdom и старые Safari
 * отдают `undefined`, и `play().catch(...)` там падает с «Cannot read
 * properties of undefined». Падало это внутри React-эффекта, то есть экран
 * отметки не отрисовывался вовсе — вместо камеры человек получал пустоту.
 */
function playSafely(video: HTMLVideoElement): void {
  void Promise.resolve(video.play()).catch(() => undefined)
}

interface StreamResult {
  stream: MediaStream | null
  state: Exclude<CameraState, 'idle'>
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
 * ПОТОК НЕ ПОДНИМАЕТСЯ САМ. Камеру включает `start()`, гасит `stop()`, и оба
 * зовёт тот, кто знает, нужна ли она прямо сейчас: диалог на сайте — при
 * открытии, Mini App — только на экране отметки и только до тех пор, пока
 * отметка не прошла. `autoStart` — исключение ровно для того случая, когда
 * компонент существует только ради съёмки и гасить камеру в нём нечем, кроме
 * размонтирования.
 */
export function useCamera({ autoStart = false }: { autoStart?: boolean } = {}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  // Номер поколения отсекает ответ запроса, который успели отменить: два
  // быстрых `start` подряд иначе оставляли бы первый поток открытым — `stop()`
  // второго срабатывает раньше, чем первый `getUserMedia` вернётся и запишется
  // в `streamRef`. Камера осталась бы занятой с горящим индикатором.
  const generationRef = useRef(0)
  // Камеру просили включить. Отдельно от `state`: свёрнутое приложение гасит
  // поток, но намерение сохраняет — на возврате его надо поднять обратно.
  const wantedRef = useRef(false)
  const [state, setState] = useState<CameraState>('idle')
  const [facing, setFacing] = useState<CameraFacing>(storedFacing)
  const facingRef = useRef(facing)
  const [canSwitch, setCanSwitch] = useState(false)

  const releaseTracks = useCallback(() => {
    generationRef.current += 1
    // Без остановки треков на iOS индикатор камеры остаётся горящим после ухода
    // с экрана.
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const stop = useCallback(() => {
    wantedRef.current = false
    releaseTracks()
    setState('idle')
  }, [releaseTracks])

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

  // Без аргумента поднимается та сторона, что выбрана сейчас: вызывающему не
  // нужно тащить `facing` через свои зависимости, чтобы просто повторить попытку.
  const start = useCallback(
    async (next?: CameraFacing) => {
      const side = next ?? facingRef.current
      releaseTracks()
      const generation = generationRef.current
      wantedRef.current = true
      facingRef.current = side

      const result = await openStream(side)
      if (generation !== generationRef.current) {
        // Пока ждали ответ, поток успели отменить или перезапросить.
        result.stream?.getTracks().forEach((track) => track.stop())
        return
      }

      streamRef.current = result.stream
      if (result.stream && videoRef.current) {
        videoRef.current.srcObject = result.stream
        // play() может отклониться на iOS, если элемент ещё не в документе;
        // поток уже назначен, и autoplay+muted его подхватит.
        playSafely(videoRef.current)
      }
      setFacing(side)
      setState(result.state)
      if (result.state === 'ready') await detectSwitchable()
    },
    [detectSwitchable, releaseTracks],
  )

  const switchCamera = useCallback(() => {
    const next: CameraFacing =
      facingRef.current === 'user' ? 'environment' : 'user'
    rememberFacing(next)
    void start(next)
  }, [start])

  /**
   * Второй, поздний путь назначения потока элементу.
   *
   * `<video>` может появиться в разметке ПОЗЖЕ потока: экран «нет доступа к
   * камере» не рисует видео вовсе, и в момент, когда повторная попытка удалась,
   * `videoRef.current` ещё null. Без этого эффекта поток открыт, индикатор
   * горит, а в кадре чёрный прямоугольник — и отметиться нельзя, потому что
   * `grabFrame` не видит размеров.
   */
  useEffect(() => {
    const video = videoRef.current
    const stream = streamRef.current
    if (!video || !stream || video.srcObject === stream) return
    video.srcObject = stream
    playSafely(video)
  }, [state, facing])

  useEffect(() => {
    if (!autoStart) return
    void start()
  }, [autoStart, start])

  // Единственный безусловный эффект: поток гасится при размонтировании, кто бы
  // его ни поднял.
  useEffect(() => releaseTracks, [releaseTracks])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (!wantedRef.current) return
      // Свёрнутое приложение отпускает камеру, развёрнутое забирает обратно:
      // иначе на возврате сотрудник видит замерший кадр и не понимает, что
      // нажимать. Намерение (`wantedRef`) при этом сохраняется.
      if (document.hidden) releaseTracks()
      else void start()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [releaseTracks, start])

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
