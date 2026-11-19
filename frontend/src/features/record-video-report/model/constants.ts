/** Длина ролика: запись останавливается сама. Сервер принимает до 31 с. */
export const MAX_RECORD_MS = 30_000

/**
 * Рекордер отдаёт данные кусками раз в секунду: по каждому куску сверяется
 * длина по `performance.now()`. Таймер в свёрнутой вкладке браузер
 * придерживает, и автостоп только по нему дал бы ролик длиннее 31 с.
 */
export const RECORDER_TIMESLICE_MS = 1000

/**
 * Сколько ждать геопозицию на «К записи». Не дождались — к камере не пускаем:
 * без координат сервер видео не примет.
 */
export const GEO_TIMEOUT_MS = 15_000

/** Битрейт записи в браузере: сервер всё равно перекодирует, а загрузка — по мобильной связи. */
export const VIDEO_BITS_PER_SECOND = 1_000_000

/**
 * Контейнеры записи по порядку предпочтения. Safari пишет только MP4, Chrome —
 * WebM; конструктор с неподдерживаемым типом бросает исключение, поэтому тип
 * выбирается проверкой `isTypeSupported`, а не наугад.
 */
export const RECORDER_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/webm;codecs=vp9,opus',
  'video/webm',
  'video/mp4',
] as const

/**
 * Задняя камера телефона и 720p: без `ideal` браузер отдаёт 640×480. На
 * компьютере `facingMode` просто не находит заднюю камеру и берёт имеющуюся.
 */
export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: {
    facingMode: 'environment',
    width: { ideal: 1280 },
    height: { ideal: 720 },
  },
  audio: true,
}
