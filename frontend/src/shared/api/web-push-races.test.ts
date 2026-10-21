import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  blockPersonalPush,
  setPushOwner,
  synchronizePush,
  runPushSessionChange,
  sendSubscription,
} from './web-push'

const saved = new Map<string, string>()
const close = vi.fn()
const fetchMock = vi.fn<typeof fetch>()
const getSubscription = vi.fn()
let userId = 1

beforeEach(() => {
  saved.clear()
  localStorage.clear()
  close.mockReset()
  getSubscription.mockReset().mockResolvedValue(null)
  userId = 1
  vi.stubGlobal('PushManager', class {})
  vi.stubGlobal('Notification', { permission: 'granted' })
  vi.stubGlobal('caches', {
    open: vi.fn(async () => ({
      match: async (key: string) => (saved.has(key) ? new Response(saved.get(key)) : undefined),
      put: async (key: string, value: Response) => {
        saved.set(key, await value.text())
      },
    })),
  })
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: vi.fn(async () => ({
        pushManager: { getSubscription },
        getNotifications: async () => [{ close }],
      })),
    },
  })
  fetchMock.mockReset().mockImplementation(async (input) => {
    if (String(input).endsWith('/auth/me')) return new Response(JSON.stringify({ id: userId }))
    if (String(input).endsWith('/push/state'))
      return new Response(JSON.stringify({ notificationsEnabled: true, browserSubscribed: true }))
    return new Response(null, { status: 204 })
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'serviceWorker')
  Reflect.deleteProperty(navigator, 'locks')
})

describe('Приватность и отмена операций Push', () => {
  it('QuotaExceededError не мешает очистить owner и закрыть показанное', async () => {
    await setPushOwner(1)
    close.mockClear()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await expect(blockPersonalPush()).resolves.toBeUndefined()
    expect(saved.get('/__push_owner')).toBe('0')
    expect(close).toHaveBeenCalledTimes(1)
  })
  it('ошибка Cache API не мешает закрыть уже показанное', async () => {
    vi.mocked(caches.open).mockRejectedValue(new Error('Cache unavailable'))
    await expect(blockPersonalPush()).resolves.toBeUndefined()
    expect(close).toHaveBeenCalledTimes(1)
  })
  it.each([true, false])('старая A не очищает B: aborted=%s', async (abort) => {
    localStorage.setItem('push:disabled:1', 'true')
    let finish!: (value: null) => void
    let entered!: () => void
    const started = new Promise<void>((resolve) => {
      entered = resolve
    })
    getSubscription.mockImplementationOnce(() => {
      entered()
      return new Promise<null>((resolve) => {
        finish = resolve
      })
    })
    const controller = new AbortController()
    const pending = synchronizePush(1, 'key', controller.signal)
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await started
    await blockPersonalPush()
    if (abort) controller.abort()
    userId = 2
    await setPushOwner(2)
    close.mockClear()
    finish(null)
    await assertion
    expect(saved.get('/__push_owner')).toBe('2')
    expect(close).not.toHaveBeenCalled()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
  })
  it('обычная синхронизация того же владельца не закрывает уведомления', async () => {
    await setPushOwner(1)
    close.mockClear()
    await setPushOwner(1)
    expect(close).not.toHaveBeenCalled()
  })
  it('без Service Worker и crypto.randomUUID вход продолжает работать', async () => {
    Reflect.deleteProperty(navigator, 'serviceWorker')
    vi.stubGlobal('crypto', {})
    const login = vi.fn(async () => ({ id: 2 }))
    expect(await runPushSessionChange(login)).toEqual({ id: 2 })
    expect(login).toHaveBeenCalledTimes(1)
  })
  it('смена сессии ждёт уже отправленный POST подписки и не позволяет вернуть старого owner', async () => {
    const queues = new Map<string, Promise<unknown>>()
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: (name: string, action: () => Promise<unknown>) => {
          const next = (queues.get(name) ?? Promise.resolve()).then(action)
          queues.set(
            name,
            next.catch(() => undefined),
          )
          return next
        },
      },
    })
    let finish!: () => void
    let entered!: () => void
    const started = new Promise<void>((resolve) => {
      entered = resolve
    })
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/auth/me')) return new Response(JSON.stringify({ id: 1 }))
      if (String(input).endsWith('/push/subscriptions')) {
        entered()
        await new Promise<void>((resolve) => {
          finish = resolve
        })
      }
      return new Response(null, { status: 204 })
    })
    const pending = sendSubscription(
      {
        toJSON: () => ({
          endpoint: 'https://fcm.googleapis.com/fcm/send/x',
          keys: { p256dh: 'key', auth: 'auth' },
        }),
      } as unknown as PushSubscription,
      1,
    )
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await started
    const login = vi.fn(async () => {
      userId = 2
    })
    const change = runPushSessionChange(login)
    for (let attempt = 0; attempt < 10; attempt++) await Promise.resolve()
    expect(login).not.toHaveBeenCalled()
    finish()
    await assertion
    await change
    expect(login).toHaveBeenCalledTimes(1)
    expect(saved.get('/__push_owner')).toBe('0')
    Reflect.deleteProperty(navigator, 'locks')
  })
})
