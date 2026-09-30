import { test, expect, type Page } from '@playwright/test'

// Telegram Mini App (КПД, задания, чаты) открывается своей страницей app.html, а
// не маршрутом админки: ради трёх экранов телефон качал бы и исполнял всё
// приложение, и в Telegram это были бы секунды пустого экрана.

const SDK_URL = 'https://telegram.org/js/telegram-web-app.js'

// Двойник SDK. Как и настоящий, берёт подпись из фрагмента `tgWebAppData`:
// сеть до telegram.org тесту не нужна, а страница видит то же самое.
const SDK_STUB = `
  (function () {
    var params = new URLSearchParams(window.location.hash.slice(1))
    var noop = function () {}
    window.Telegram = {
      WebApp: {
        initData: params.get('tgWebAppData') || '',
        colorScheme: 'light',
        ready: noop,
        expand: noop,
        close: noop,
        enableClosingConfirmation: noop,
        disableClosingConfirmation: noop,
        BackButton: { show: noop, hide: noop, onClick: noop, offClick: noop },
        HapticFeedback: { notificationOccurred: noop },
      },
    }
  })()
`

const SIGNED =
  '#tgWebAppData=' +
  encodeURIComponent('query_id=1&user=%7B%22id%22%3A1%7D&auth_date=1&hash=abc')

const REPORT = 'Разобрал заявки по контрактам и созвонился с ПССИ Ош'

const TODAY = {
  day: '2026-09-29',
  report: null,
  reportFormat: 'text',
  editedByAdmin: false,
}

interface Call {
  method: string
  path: string
  body: unknown
}

/** Подменяет SDK и API; возвращает пути всех запросов страницы и вызовы API. */
async function stub(page: Page): Promise<{ requested: string[]; calls: Call[] }> {
  const requested: string[] = []
  const calls: Call[] = []
  page.on('request', (request) => {
    requested.push(new URL(request.url()).pathname)
  })

  await page.route(SDK_URL, (route) =>
    route.fulfill({ contentType: 'application/javascript', body: SDK_STUB }),
  )
  // Сокет чата здесь не нужен: экраны проверяются запросами.
  await page.route((url) => url.pathname.startsWith('/socket.io/'), (route) =>
    route.abort(),
  )
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const raw = request.postData()
    calls.push({
      method: request.method(),
      path,
      body: raw === null ? null : (JSON.parse(raw) as unknown),
    })
    if (path === '/api/miniapp/session') {
      return route.fulfill({
        json: { userId: 5, fullName: 'Иван Иванов', language: 'ru' },
      })
    }
    if (path === '/api/kpd/me') return route.fulfill({ json: TODAY })
    if (path === '/api/kpd/me/report') {
      return route.fulfill({ json: { ...TODAY, report: REPORT } })
    }
    if (path === '/api/tasks') return route.fulfill({ json: [] })
    if (path === '/api/chat/me') {
      return route.fulfill({ json: { userId: 5, cabinet: null } })
    }
    return route.fulfill({ status: 404, json: {} })
  })
  return { requested, calls }
}

test('should_open_the_home_screen_from_its_own_entry', async ({ page }) => {
  const { requested, calls } = await stub(page)

  await page.goto('/app' + SIGNED)

  await expect(
    page.getByRole('heading', { name: 'Здравствуйте, Иван Иванов' }),
  ).toBeVisible()
  await expect(page.getByText('Сегодня КПД ещё не написан')).toBeVisible()
  await expect(page.getByText('Вам не назначен кабинет')).toBeVisible()

  // Вход — обменом подписи Telegram; админка на старте спрашивает сессию
  // (/api/auth/me), Mini App — нет.
  expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/miniapp/session' })
  expect(calls.map((call) => call.path)).not.toContain('/api/auth/me')

  // Dev-сервер отдаёт модули поштучно, и видно, что страница не тянет чужих
  // страниц. Протечка сюда любой из них и есть вернувшаяся медлительность.
  const pages = requested.filter((path) => path.startsWith('/src/pages/'))
  expect(pages.length).toBeGreaterThan(0)
  expect(
    pages.filter(
      (path) =>
        !path.startsWith('/src/pages/miniapp/') &&
        !path.startsWith('/src/pages/chats/'),
    ),
  ).toEqual([])
})

// Кнопка «Написать КПД» в ответ на /day открывает сразу сегодняшний день.
test('should_write_todays_report_from_the_bot_button', async ({ page }) => {
  const { calls } = await stub(page)

  await page.goto('/app?to=%2Fkpd%2Ftoday' + SIGNED)
  await expect(page.getByRole('heading', { name: 'Мой КПД за сегодня' })).toBeVisible()

  await page.getByRole('textbox', { name: 'КПД за день' }).click()
  await page.keyboard.type(REPORT)
  await page.getByRole('button', { name: 'Сохранить' }).click()

  await expect
    .poll(() => calls.find((call) => call.method === 'PUT')?.path)
    .toBe('/api/kpd/me/report')
  expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    day: '2026-09-29',
  })
})

test('should_ask_to_open_from_the_bot_when_opened_without_signature', async ({
  page,
}) => {
  const { calls } = await stub(page)

  await page.goto('/app')

  await expect(
    page.getByText(
      'Приложение открывается из Telegram: нажмите «Открыть» в меню бота.',
    ),
  ).toBeVisible()
  expect(calls).toEqual([])
})
