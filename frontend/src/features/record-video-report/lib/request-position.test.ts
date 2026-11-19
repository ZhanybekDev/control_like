import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubGeolocation } from '@/shared/lib/test-utils'
import { requestPosition } from './request-position'

const TIMEOUT_MS = 15_000

describe('requestPosition', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('should_return_the_coordinates_with_a_rounded_accuracy', async () => {
    stubGeolocation({ coords: { latitude: 42.8746, longitude: 74.5698, accuracy: 11.6 } })

    await expect(requestPosition(TIMEOUT_MS)).resolves.toEqual({
      status: 'ready',
      coordinates: { latitude: 42.8746, longitude: 74.5698, accuracyM: 12 },
    })
  })

  // Позиция «по IP» грубее, чем принимает сервер (400 после съёмки): её
  // отвергаем сразу — тем же текстом, что и «не удалось определить».
  it('should_refuse_a_position_coarser_than_the_server_accepts', async () => {
    stubGeolocation({ coords: { latitude: 42.87, longitude: 74.59, accuracy: 100_001 } })

    await expect(requestPosition(TIMEOUT_MS)).resolves.toEqual({
      status: 'failed',
      reason: 'unavailable',
    })
  })

  it('should_accept_a_position_exactly_at_the_server_limit', async () => {
    stubGeolocation({ coords: { latitude: 42.87, longitude: 74.59, accuracy: 100_000 } })

    await expect(requestPosition(TIMEOUT_MS)).resolves.toMatchObject({ status: 'ready' })
  })

  it.each([
    [1, 'denied'],
    [2, 'unavailable'],
    [3, 'timeout'],
  ] as const)('should_map_error_code_%s_to_%s', async (errorCode, reason) => {
    stubGeolocation({ errorCode })

    await expect(requestPosition(TIMEOUT_MS)).resolves.toEqual({ status: 'failed', reason })
  })

  // Вне https браузер геолокацию прячет — спрашивать её бессмысленно, и
  // человеку нужен свой текст, а не «запрещено».
  it('should_report_an_insecure_page_without_asking', async () => {
    const geo = stubGeolocation({ insecure: true })

    await expect(requestPosition(TIMEOUT_MS)).resolves.toEqual({ status: 'failed', reason: 'insecure' })
    expect(geo.getCurrentPosition).not.toHaveBeenCalled()
  })

  it('should_report_a_browser_without_geolocation', async () => {
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('navigator', { ...globalThis.navigator, geolocation: undefined })

    await expect(requestPosition(TIMEOUT_MS)).resolves.toEqual({
      status: 'failed',
      reason: 'unsupported',
    })
  })

  // Окно разрешения может висеть сколько угодно: свой таймер обрывает
  // ожидание, а ответ, пришедший после него, уже ничего не меняет.
  it('should_give_up_on_its_own_timer_and_ignore_a_late_answer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const geo = stubGeolocation({ pending: true })

    const result = requestPosition(TIMEOUT_MS)
    vi.advanceTimersByTime(TIMEOUT_MS)
    geo.answer({ latitude: 42.87, longitude: 74.59, accuracy: 10 })

    await expect(result).resolves.toEqual({ status: 'failed', reason: 'timeout' })
  })
})
