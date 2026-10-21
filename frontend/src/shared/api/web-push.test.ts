import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  releasePushOnLogout,
  subscribeToPush,
  synchronizePush,
  PushRegistrationTimeout,
} from './web-push'

// Сервер — подменённый `fetch`, как в остальных тестах: запросы идут через
// настоящий клиент API.
const fetchMock = vi.fn<typeof fetch>()

function serverAnswers(status: number): void {
  fetchMock.mockImplementation(async () => new Response(null, { status }))
}

function serverUnreachable(): void {
  fetchMock.mockImplementation(async () => {
    throw new TypeError('Failed to fetch')
  })
}

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc'

/** Браузер с подпиской; `unsubscribe` ведёт себя, как скажет тест. */
function browserWithSubscription(unsubscribe: () => Promise<boolean>) {
  const subscription = { endpoint: ENDPOINT, unsubscribe: vi.fn(unsubscribe) }
  vi.stubGlobal('PushManager', class {})
  vi.stubGlobal('Notification', class {})
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: vi.fn(async () => ({
        pushManager: { getSubscription: vi.fn(async () => subscription) },
        getNotifications: vi.fn(async () => []),
      })),
    },
  })
  return subscription
}

describe('releasePushOnLogout', () => {
  beforeEach(() => {
    localStorage.clear()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('unsubscribes the browser without bothering the server', async () => {
    const subscription = browserWithSubscription(async () => true)
    await releasePushOnLogout()
    expect(subscription.unsubscribe).toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  // На общем компьютере следующий вошедший не должен получать чужое: браузер
  // отказал — подписку удаляет сервер, пока сессия ещё жива.
  it('asks the server to forget the subscription when the browser refuses', async () => {
    browserWithSubscription(async () => {
      throw new Error('push service unavailable')
    })
    serverAnswers(204)
    await releasePushOnLogout()
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toMatch(/\/push\/subscriptions\/unsubscribe$/)
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ endpoint: ENDPOINT })
  })

  it('asks the server too when the browser quietly declines to unsubscribe', async () => {
    browserWithSubscription(async () => false)
    serverAnswers(204)
    await releasePushOnLogout()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  // Не выйти хуже, чем получить лишнее уведомление.
  it('never blocks the logout even when both refuse', async () => {
    browserWithSubscription(async () => {
      throw new Error('push service unavailable')
    })
    serverUnreachable()
    await expect(releasePushOnLogout()).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalled()
  })

  it('does nothing in a browser without web push', async () => {
    await expect(releasePushOnLogout()).resolves.toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('зависшая native-отписка ограничена по времени и передаётся серверу', async () => {
    vi.useFakeTimers()
    browserWithSubscription(() => new Promise(() => {}))
    serverAnswers(204)
    const result = expect(releasePushOnLogout()).resolves.toBeUndefined()
    await vi.advanceTimersByTimeAsync(5000)
    await result
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/subscriptions\/unsubscribe$/)
  })
  it('не зависает навсегда при отсутствии ответа push-провайдера', async () => {
    vi.useFakeTimers()
    browserWithSubscription(async () => true)
    vi.stubGlobal('Notification', { permission: 'granted', requestPermission: vi.fn() })
    const registration = {
      pushManager: { getSubscription: async () => null, subscribe: () => new Promise(() => {}) },
    }
    Object.assign(navigator.serviceWorker, {
      register: async () => registration,
      ready: Promise.resolve(registration),
    })
    const result = expect(subscribeToPush('AQ', 5)).rejects.toBeInstanceOf(PushRegistrationTimeout)
    await vi.advanceTimersByTimeAsync(20_000)
    await result
    expect(fetchMock).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('не восстанавливает явно выключенную подписку при синхронизации', async () => {
    browserWithSubscription(async () => true)
    vi.stubGlobal('Notification', { permission: 'granted' })
    localStorage.setItem('push:disabled:5', 'true')
    fetchMock.mockImplementation(async (input, options) => {
      if (String(input).endsWith('/auth/me')) return new Response(JSON.stringify({ id: 5 }))
      if (String(input).endsWith('/push/state'))
        return new Response(
          JSON.stringify({ notificationsEnabled: false, browserSubscribed: false }),
        )
      expect(options?.method).toBe('POST')
      expect(String(input)).toMatch(/subscriptions\/unsubscribe$/)
      return new Response(null, { status: 204 })
    })
    expect(await synchronizePush(5, 'key')).toEqual({
      notificationsEnabled: false,
      browserSubscribed: false,
    })
    expect(
      fetchMock.mock.calls.some(([input]) => String(input).endsWith('/push/subscriptions')),
    ).toBe(false)
  })
})
