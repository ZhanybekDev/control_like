/*
 * Service worker Control Like — только уведомления браузера (Web Push).
 * Запросы сайта он не перехватывает и ничего не кэширует.
 *
 * Сервер шлёт push, только когда ни одна вкладка сайта не на экране, поэтому
 * уведомление показывается всегда: тост на странице его в этот момент не
 * дублирует.
 */

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  const { title, body, link, tag } = event.data.json()
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      // Одна строка на тред: новое сообщение заменяет прежнее и звучит снова.
      tag,
      renotify: true,
      icon: '/logo.png',
      data: { link },
    }),
  )
})

// Открытая вкладка сайта переходит к событию сама (роутером, без перезагрузки);
// если вкладок нет — открывается новая.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { link } = event.notification.data
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })
      const tab = windows.find(
        (client) => new URL(client.url).origin === self.location.origin,
      )
      if (tab) {
        await tab.focus()
        tab.postMessage({ type: 'open-link', link })
        return
      }
      await self.clients.openWindow(link)
    })(),
  )
})
