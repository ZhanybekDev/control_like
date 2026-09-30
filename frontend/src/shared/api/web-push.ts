import { apiGet, apiPost } from './client'

const SERVICE_WORKER_URL = '/sw.js'

/** Человек запретил уведомления сайту — включить их может только он сам, в браузере. */
export class PushPermissionDenied extends Error {
  constructor() {
    super('Уведомления для сайта запрещены в настройках браузера')
    this.name = 'PushPermissionDenied'
  }
}

export function isWebPushSupported(): boolean {
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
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
export async function subscribeToPush(publicKey: string): Promise<void> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new PushPermissionDenied()
  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL)
  await navigator.serviceWorker.ready
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToBytes(publicKey),
    }))
  await sendSubscription(subscription)
}

/**
 * Напоминает серверу подписку этого браузера — и привязывает её к тому, кто
 * вошёл сейчас. Идемпотентно: сервер просто перезаписывает строку.
 */
export async function sendSubscription(subscription: PushSubscription): Promise<void> {
  const { endpoint, keys } = subscription.toJSON()
  if (!endpoint || !keys?.p256dh || !keys.auth) {
    throw new Error('Браузер вернул неполную подписку на уведомления')
  }
  await apiPost('/push/subscriptions', {
    endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
  })
}

/**
 * Отписать этот браузер у push-сервиса. После этого ни одно уведомление
 * сюда уже не дойдёт; строку подписки наш сервер удалит сам, получив от
 * push-сервиса «подписки больше нет». Возвращает адрес снятой подписки.
 *
 * Этого достаточно при выходе из аккаунта: там запрос к нашему серверу не
 * нужен, и выход не должен зависеть от того, пройдёт ли он.
 */
export async function dropBrowserPushSubscription(): Promise<string | null> {
  const subscription = await currentPushSubscription()
  if (!subscription) return null
  const { endpoint } = subscription
  await subscription.unsubscribe()
  return endpoint
}

/**
 * Снять подписку этого браузера перед выходом из аккаунта.
 *
 * Выход не должен от неё зависеть: не выйти на общем компьютере хуже, чем
 * получить лишнее уведомление. Поэтому отказ браузера не прерывает выход, а
 * подписка в таком случае удаляется у нас — пока сессия ещё жива, — и сервер
 * перестаёт на неё слать. Не удалось и это — выход всё равно выполняется.
 */
export async function releasePushOnLogout(): Promise<void> {
  let endpoint: string | null = null
  try {
    const subscription = await currentPushSubscription()
    if (!subscription) return
    endpoint = subscription.endpoint
    // `false` — браузер отказал молча, без исключения: подписка жива.
    if (await subscription.unsubscribe()) return
  } catch {
    // Отказ браузера — ниже подписку снимает сервер.
  }
  if (endpoint === null) return
  try {
    await apiPost('/push/subscriptions/unsubscribe', { endpoint })
  } catch {
    // Выход важнее: см. комментарий к функции.
  }
}

/** Выключить уведомления в этом браузере: у push-сервиса и у нас. */
export async function unsubscribeFromPush(): Promise<void> {
  const endpoint = await dropBrowserPushSubscription()
  if (endpoint === null) return
  await apiPost('/push/subscriptions/unsubscribe', { endpoint })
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
