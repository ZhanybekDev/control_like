import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const source = readFileSync(`${process.cwd()}/public/sw.js`, 'utf8')
const personal = {
  title: 'Личная задача',
  body: 'Конфиденциальный текст',
  link: '/tasks/7',
  userId: 5,
}

describe('Service Worker — приватность Push', () => {
  let owner: number
  let fetchMock: ReturnType<typeof vi.fn>
  let show: ReturnType<typeof vi.fn>
  let openWindow: ReturnType<typeof vi.fn>
  let handlers: Map<string, (event: unknown) => void>
  let displayed: { data: { userId: number | null }; close: ReturnType<typeof vi.fn> }[]
  beforeEach(() => {
    owner = 5
    handlers = new Map()
    displayed = [
      { data: { userId: 5 }, close: vi.fn() },
      { data: { userId: 6 }, close: vi.fn() },
      { data: { userId: null }, close: vi.fn() },
    ]
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 5 }), { status: 200 }))
    show = vi.fn(async () => undefined)
    openWindow = vi.fn(async () => undefined)
    runInNewContext(source, {
      self: {
        addEventListener: (name: string, handler: (event: unknown) => void) =>
          handlers.set(name, handler),
        navigator: { locks: { request: async (_name: string, fn: () => Promise<void>) => fn() } },
        location: { origin: 'https://ssi-push.test' },
        registration: { showNotification: show, getNotifications: async () => displayed },
        clients: { matchAll: async () => [], openWindow },
      },
      caches: { open: async () => ({ match: async () => new Response(String(owner)) }) },
      fetch: fetchMock,
      URL,
      AbortController,
      setTimeout,
      clearTimeout,
      console,
    })
  })
  async function push(notification: unknown = personal) {
    let pending: Promise<void> | undefined
    handlers.get('push')!({
      data: { json: () => ({ title: 'ССИ', body: '', link: '/', tag: 'test', notification }) },
      waitUntil: (promise: Promise<void>) => {
        pending = promise
      },
    })
    await pending
  }
  it('показывает личное только при совпадении локального владельца и действующей сессии', async () => {
    await push()
    expect(show).toHaveBeenCalledWith(
      personal.title,
      expect.objectContaining({ body: personal.body, data: { userId: 5, link: '/tasks/7' } }),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/me',
      expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' }),
    )
  })
  it('после выхода не показывает личное даже при ещё действующей cookie', async () => {
    owner = 0
    await push()
    expect(show).toHaveBeenCalledWith(
      'ССИ',
      expect.objectContaining({ body: '', data: { userId: null, link: '/' } }),
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('при смене аккаунта не раскрывает уведомление предыдущего', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: 6 })))
    await push()
    expect(show).toHaveBeenCalledWith('ССИ', expect.objectContaining({ body: '' }))
  })
  it('не раскрывает личное при истёкшей сессии', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))
    await push()
    expect(show).toHaveBeenCalledWith('ССИ', expect.objectContaining({ body: '' }))
    expect(displayed[0].close).toHaveBeenCalledOnce()
    expect(displayed[1].close).toHaveBeenCalledOnce()
    expect(displayed[2].close).not.toHaveBeenCalled()
  })
  it('старый Push A закрывает только уведомления A, сохраняя актуальные уведомления B', async () => {
    owner = 6
    await push()
    expect(displayed[0].close).toHaveBeenCalledOnce()
    expect(displayed[1].close).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(show).toHaveBeenCalledWith('ССИ', expect.objectContaining({ body: '' }))
  })
  it('не раскрывает личное при сетевой ошибке', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))
    await push()
    expect(show).toHaveBeenCalledWith('ССИ', expect.objectContaining({ body: '' }))
  })
  it('повторно проверяет владельца после запроса авторизации', async () => {
    fetchMock.mockImplementation(async () => {
      owner = 0
      return new Response(JSON.stringify({ id: 5 }))
    })
    await push()
    expect(show).toHaveBeenCalledWith('ССИ', expect.objectContaining({ body: '' }))
  })
  it('не доверяет персональному содержимому legacy-формата', async () => {
    await push(null)
    expect(show).toHaveBeenCalledWith('ССИ', expect.objectContaining({ body: '' }))
  })
  it('после смены аккаунта не открывает личную ссылку из уже показанного уведомления', async () => {
    owner = 6
    let pending: Promise<void> | undefined
    handlers.get('notificationclick')!({
      notification: { close: vi.fn(), data: { userId: 5, link: '/tasks/7' } },
      waitUntil: (promise: Promise<void>) => {
        pending = promise
      },
    })
    await pending
    expect(openWindow).toHaveBeenCalledWith('/')
  })
  it('не открывает внешний URL из уведомления', async () => {
    await push({ ...personal, link: '//evil.example/secret' })
    expect(show).toHaveBeenCalledWith(
      personal.title,
      expect.objectContaining({ data: { userId: 5, link: '/' } }),
    )
  })
})
