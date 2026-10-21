const OWNER_CACHE = 'ssi-push-owner-v1'
const OWNER_URL = '/__push_owner'
const NEUTRAL_TITLE = 'ССИ'
const AUTH_TIMEOUT_MS = 8000

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

async function ownerMatches(userId) {
  try {
    const cache = await caches.open(OWNER_CACHE)
    const value = await cache.match(OWNER_URL)
    return value !== undefined && (await value.text()) === String(userId)
  } catch (error) {
    console.warn('Push: cannot verify browser owner', error)
    return false
  }
}

async function authorized(userId) {
  if (!Number.isSafeInteger(userId)) return false
  if (!(await ownerMatches(userId))) {
    await closePersonalNotifications(userId)
    return false
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS)
  try {
    const response = await fetch('/api/auth/me', {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!response.ok) {
      await closePersonalNotifications()
      return false
    }
    const user = await response.json()
    const allowed = user.id === userId && (await ownerMatches(userId))
    if (!allowed) await closePersonalNotifications(userId)
    return allowed
  } catch (error) {
    console.warn('Push: current session is unavailable', error)
    await closePersonalNotifications()
    return false
  } finally {
    clearTimeout(timeout)
  }
}

async function closePersonalNotifications(userId) {
  const notifications = await self.registration.getNotifications()
  notifications.filter((notification) => notification.data?.userId != null &&
    (userId === undefined || notification.data.userId === userId))
    .forEach((notification) => notification.close())
}

function internalLink(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/'
  const url = new URL(value, self.location.origin)
  return url.origin === self.location.origin ? `${url.pathname}${url.search}${url.hash}` : '/'
}

self.addEventListener('push', (event) => {
  const show = async () => {
    let data
    try {
      data = event.data?.json()
    } catch (error) {
      console.warn('Push: invalid payload', error)
    }
    const notification = data?.notification
    const personal =
      notification && !!self.navigator.locks && (await authorized(notification.userId))
    const visible = personal ? notification : { title: NEUTRAL_TITLE, body: '', link: '/' }
    await self.registration.showNotification(
      typeof visible.title === 'string' ? visible.title : NEUTRAL_TITLE,
      {
        body: typeof visible.body === 'string' ? visible.body : '',
        tag: typeof data?.tag === 'string' ? data.tag : 'ssi-notification',
        renotify: true,
        icon: '/logo.png',
        data: { link: internalLink(visible.link), userId: personal ? notification.userId : null },
      },
    )
  }
  event.waitUntil(
    self.navigator.locks ? self.navigator.locks.request('ssi-push-owner', show) : show(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const data = event.notification.data
      const link = data && (await authorized(data.userId)) ? internalLink(data.link) : '/'
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const tab = windows.find(
        (client) =>
          new URL(client.url).origin === self.location.origin &&
          new URL(client.url).pathname !== '/app',
      )
      if (tab) {
        await tab.focus()
        tab.postMessage({ type: 'open-link', link })
      } else {
        await self.clients.openWindow(link)
      }
    })(),
  )
})
