import { VIDEO_REPORT_MAX_ACCURACY_M, type VideoReportCoordinates } from '@/entities/video-report'

/**
 * Почему геопозиции нет:
 * - `insecure` — страница открыта не по https, и браузер прячет геолокацию;
 * - `unsupported` — браузер её не умеет;
 * - `denied` — человек или настройки телефона запретили её сайту;
 * - `unavailable` — разрешено, но телефон не смог определить точку или
 *   определил её грубее, чем принимает сервер (`VIDEO_REPORT_MAX_ACCURACY_M`);
 * - `timeout` — не дождались ответа, в том числе на сам запрос разрешения.
 */
export type PositionFailure = 'insecure' | 'unsupported' | 'denied' | 'unavailable' | 'timeout'

export type PositionResult =
  | { status: 'ready'; coordinates: VideoReportCoordinates }
  | { status: 'failed'; reason: PositionFailure }

// Коды `GeolocationPositionError` — числа из спецификации: самого класса нет
// ни в jsdom, ни в части встроенных браузеров.
const PERMISSION_DENIED = 1
const POSITION_UNAVAILABLE = 2

function failureOf(error: GeolocationPositionError): PositionFailure {
  switch (error.code) {
    case PERMISSION_DENIED:
      return 'denied'
    case POSITION_UNAVAILABLE:
      return 'unavailable'
    default:
      return 'timeout'
  }
}

/**
 * Геопозиция выезда. Без неё видео не принимается, поэтому каждая причина
 * отказа возвращается своей: человеку показывают, что именно включить.
 *
 * Свой таймер нужен поверх `timeout` браузера: тот отсчитывается только после
 * ответа на запрос разрешения, а окно разрешения может висеть сколько угодно.
 * Ответ, пришедший после своего таймера, уже не принимается — повтор
 * мгновенный, разрешение к тому времени выдано.
 *
 * Permissions API не используется: в iOS Safari событие `change` при выдаче
 * разрешения не приходит, и состояние берётся из ответа `getCurrentPosition`.
 */
export function requestPosition(timeoutMs: number): Promise<PositionResult> {
  if (!window.isSecureContext) return Promise.resolve({ status: 'failed', reason: 'insecure' })
  if (!navigator.geolocation) return Promise.resolve({ status: 'failed', reason: 'unsupported' })
  return new Promise((resolve) => {
    let settled = false
    const settle = (result: PositionResult) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(result)
    }
    const timer = window.setTimeout(() => settle({ status: 'failed', reason: 'timeout' }), timeoutMs)
    navigator.geolocation.getCurrentPosition(
      (position) =>
        // Слишком грубую позицию сервер отвергнет — отказываем сразу, до
        // камеры, а не после съёмки и загрузки ролика.
        settle(
          position.coords.accuracy > VIDEO_REPORT_MAX_ACCURACY_M
            ? { status: 'failed', reason: 'unavailable' }
            : {
                status: 'ready',
                coordinates: {
                  latitude: position.coords.latitude,
                  longitude: position.coords.longitude,
                  accuracyM: Math.round(position.coords.accuracy),
                },
              },
        ),
      (error) => settle({ status: 'failed', reason: failureOf(error) }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    )
  })
}
