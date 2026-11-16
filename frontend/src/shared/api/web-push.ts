import { i18next } from '@/shared/i18n'
import { apiGet, apiPost } from './client'

const SERVICE_WORKER_URL = '/sw.js'
const OWNER_CACHE = 'ssi-push-owner-v1'
const OWNER_URL = '/__push_owner'
const OWNER_LOCK = 'ssi-push-owner'
const PUSH_SUBSCRIBE_TIMEOUT_MS = 20_000
const PUSH_LOGOUT_TIMEOUT_MS = 5000

/** Человек запретил уведомления сайту — включить их может только он сам, в браузере. */
export class PushPermissionDenied extends Error {
  constructor() {
    super(i18next.t('notifications.push.deniedError'))
    this.name = 'PushPermissionDenied'
  }
}

export class PushRegistrationTimeout extends Error {
  constructor() {
    super('Push registration timed out')
    this.name = 'PushRegistrationTimeout'
  }
}

export function isWebPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

/** Публичный VAPID-ключ сервера; null — Web Push на сервере не настроен. */
export async function fetchPushKey(signal?: AbortSignal): Promise<string | null> {
  const { publicKey } = await apiGet<{ publicKey: string | null }>('/push/vapid-key', {
    signal,
  })
  return publicKey
}

/** Подписка этого браузера, если он уже подписан. */
export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null
  const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL)
  return registration ? registration.pushManager.getSubscription() : null
}

/**
 * Разрешение, service worker, подписка у push-сервиса браузера и её адрес —
 * серверу. Вызывается только по нажатию: без жеста пользователя браузер
 * запрос разрешения не покажет.
 */
interface PushOperation {
  userId: number
  epoch: string
  signal?: AbortSignal
}

let localEpoch = ''
const disabledInMemory = new Map<number, boolean>()
const EPOCH_URL = '/__push_epoch'
const MUTATION_LOCK = 'ssi-push-subscription'

async function withLock<T>(name: string, action: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request(name, action) : action()
}

async function readEpoch(): Promise<string> {
  if (!localEpoch) localEpoch = crypto.randomUUID()
  if (!('caches' in globalThis)) return localEpoch
  const cache = await caches.open(OWNER_CACHE)
  const stored = await cache.match(EPOCH_URL)
  if (stored) return stored.text()
  await cache.put(EPOCH_URL, new Response(localEpoch))
  return localEpoch
}

async function operation(userId: number, signal?: AbortSignal): Promise<PushOperation> {
  return { userId, signal, epoch: await withLock(OWNER_LOCK, readEpoch) }
}

async function checkOperation(op: PushOperation): Promise<void> {
  if (op.signal?.aborted || op.epoch !== (await readEpoch()))
    throw new DOMException('Push operation is no longer current', 'AbortError')
}

async function mutateCurrent<T>(op: PushOperation, action: () => Promise<T>): Promise<T> {
  return withLock(MUTATION_LOCK, async () => {
    await checkOperation(op)
    const user = await apiGet<{ id: number }>('/auth/me', { signal: op.signal })
    await checkOperation(op)
    if (user.id !== op.userId) throw new DOMException('Account changed', 'AbortError')
    const result = await action()
    await checkOperation(op)
    return result
  })
}

async function closeNotifications(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL)
  const notifications = await registration?.getNotifications()
  notifications?.forEach((notification) => notification.close())
}

export async function setPushOwner(userId: number | null, epoch?: string): Promise<void> {
  await withLock(OWNER_LOCK, async () => {
    if (epoch !== undefined && epoch !== (await readEpoch()))
      throw new DOMException('Push owner changed', 'AbortError')
    let close = true
    try {
      if ('caches' in globalThis) {
        const cache = await caches.open(OWNER_CACHE)
        const previous = await cache.match(OWNER_URL)
        const previousId = previous ? await previous.text() : null
        await cache.put(OWNER_URL, new Response(String(userId ?? 0)))
        close = userId === null || previousId !== String(userId)
      }
    } finally {
      if (close) await closeNotifications()
    }
  })
}

/** Очистка уведомлений не зависит от доступности localStorage или Cache API. */
export async function blockPersonalPush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  localEpoch = crypto.randomUUID()
  try {
    await withLock(OWNER_LOCK, async () => {
      try {
        if ('caches' in globalThis) {
          const cache = await caches.open(OWNER_CACHE)
          await cache.put(EPOCH_URL, new Response(localEpoch))
          await cache.put(OWNER_URL, new Response('0'))
        }
      } finally {
        await closeNotifications()
      }
    })
  } catch (error) {
    console.warn('Push: cannot clear browser state', error)
  }
}

/** Авторизация меняется после завершения уже отправленных запросов подписки. */
export async function runPushSessionChange<T>(action: () => Promise<T>): Promise<T> {
  await blockPersonalPush()
  return withLock(MUTATION_LOCK, action)
}

async function pushDisabled(userId: number): Promise<boolean> {
  try {
    if ('caches' in globalThis) {
      const value = await (await caches.open(OWNER_CACHE)).match(`/__push_disabled_${userId}`)
      if (value) return (await value.text()) === 'true'
    }
    return (
      disabledInMemory.get(userId) ?? localStorage.getItem(`push:disabled:${userId}`) === 'true'
    )
  } catch (error) {
    console.warn('Push: cannot read preference', error)
    return disabledInMemory.get(userId) ?? false
  }
}

export async function setPushDisabled(userId: number, disabled: boolean): Promise<void> {
  disabledInMemory.set(userId, disabled)
  try {
    if ('caches' in globalThis)
      await (
        await caches.open(OWNER_CACHE)
      ).put(`/__push_disabled_${userId}`, new Response(String(disabled)))
  } catch (error) {
    console.warn('Push: cannot store preference in Cache API', error)
  }
  try {
    localStorage.setItem(`push:disabled:${userId}`, String(disabled))
  } catch (error) {
    console.warn('Push: cannot store preference in localStorage', error)
  }
}

export async function subscribeToPush(
  publicKey: string,
  userId: number,
  existing?: PushOperation,
): Promise<void> {
  const op = existing ?? (await operation(userId))
  const permission =
    Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission
  await checkOperation(op)
  if (permission !== 'granted') throw new PushPermissionDenied()
  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL)
  await navigator.serviceWorker.ready
  await checkOperation(op)
  let subscription = await registration.pushManager.getSubscription()
  await checkOperation(op)
  if (!subscription) {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      subscription = await Promise.race([
        registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToBytes(publicKey),
        }),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new PushRegistrationTimeout()), PUSH_SUBSCRIBE_TIMEOUT_MS)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  await checkOperation(op)
  await registerSubscription(subscription, op)
}

async function registerSubscription(
  subscription: PushSubscription,
  op: PushOperation,
): Promise<void> {
  await mutateCurrent(op, async () => {
    const { endpoint, keys } = subscription.toJSON()
    if (!endpoint || !keys?.p256dh || !keys.auth)
      throw new Error(i18next.t('notifications.push.incompleteSubscription'))
    await apiPost('/push/subscriptions', {
      expectedUserId: op.userId,
      endpoint,
      keys: { p256dh: keys.p256dh, auth: keys.auth },
    })
    await checkOperation(op)
    await setPushOwner(op.userId, op.epoch)
  })
}

export async function sendSubscription(
  subscription: PushSubscription,
  userId: number,
): Promise<void> {
  await registerSubscription(subscription, await operation(userId))
}

export async function dropBrowserPushSubscription(): Promise<string | null> {
  const subscription = await currentPushSubscription()
  if (!subscription) return null
  await subscription.unsubscribe()
  return subscription.endpoint
}

export async function releasePushOnLogout(): Promise<void> {
  await blockPersonalPush()
  let endpoint: string | null = null
  try {
    const subscription = await logoutDeadline(currentPushSubscription())
    if (!subscription) return
    endpoint = subscription.endpoint
    if (await logoutDeadline(subscription.unsubscribe())) return
  } catch (error) {
    console.warn('Push: browser unsubscribe failed', error)
  }
  if (endpoint !== null) {
    try {
      await apiPost('/push/subscriptions/unsubscribe', { endpoint })
    } catch (error) {
      console.warn('Push: server unsubscribe failed; logout will revoke binding', error)
    }
  }
}

async function logoutDeadline<T>(pending: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Push logout timed out')), PUSH_LOGOUT_TIMEOUT_MS)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export interface PushState {
  notificationsEnabled: boolean
  browserSubscribed: boolean
}
export function fetchPushState(signal?: AbortSignal): Promise<PushState> {
  return apiGet('/push/state', { signal })
}

export async function synchronizePush(
  userId: number,
  publicKey: string,
  signal?: AbortSignal,
): Promise<PushState> {
  const op = await operation(userId, signal)
  const currentUser = await apiGet<{ id: number }>('/auth/me', { signal })
  await checkOperation(op)
  if (currentUser.id !== userId) throw new DOMException('Account changed', 'AbortError')
  let subscription = await currentPushSubscription()
  await checkOperation(op)
  const disabled = await pushDisabled(userId)
  await checkOperation(op)
  if (Notification.permission === 'granted' && !disabled) {
    if (!subscription) {
      await subscribeToPush(publicKey, userId, op)
      subscription = await currentPushSubscription()
      await checkOperation(op)
    } else await registerSubscription(subscription, op)
  } else {
    await mutateCurrent(op, async () => {
      await setPushOwner(null, op.epoch)
      await checkOperation(op)
      await apiPost('/push/subscriptions/unsubscribe', {
        expectedUserId: userId,
        ...(subscription ? { endpoint: subscription.endpoint } : {}),
      })
    })
  }
  await checkOperation(op)
  return fetchPushState(signal)
}

export async function unsubscribeFromPush(userId: number): Promise<void> {
  await blockPersonalPush()
  const op = await operation(userId)
  const subscription = await currentPushSubscription()
  await mutateCurrent(op, async () => {
    await setPushOwner(null, op.epoch)
    await apiPost('/push/subscriptions/unsubscribe', {
      expectedUserId: userId,
      ...(subscription ? { endpoint: subscription.endpoint } : {}),
    })
    await checkOperation(op)
    if (subscription && !(await subscription.unsubscribe()))
      throw new Error(i18next.t('notifications.push.unsubscribeUnconfirmed'))
  })
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = `${value}${'='.repeat((4 - (value.length % 4)) % 4)}`
  const binary = atob(padded.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}
