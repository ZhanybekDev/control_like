import { test, expect, type Page } from '@playwright/test'

// Telegram Mini App «КПД за сегодня» открывается своей страницей kpd.html, а не
// маршрутом админки: ради одного поля телефон качал и исполнял всё приложение,
// и в Telegram это были секунды пустого экрана.

const SDK_URL = 'https://telegram.org/js/telegram-web-app.js'

declare global {
  interface Window {
    /** Двойник SDK отмечает здесь вызов `close()` — иначе он не оставляет следа. */
    __kpdClosed?: boolean
  }
}

// Двойник SDK. Как и настоящий, берёт подпись из фрагмента `tgWebAppData`:
// сеть до telegram.org тесту не нужна, а страница видит то же самое.
const SDK_STUB = `
  (function () {
    var params = new URLSearchParams(window.location.hash.slice(1))
    window.Telegram = {
      WebApp: {
        initData: params.get('tgWebAppData') || '',
        ready: function () {},
        expand: function () {},
        close: function () {
          window.__kpdClosed = true
        },
      },
    }
  })()
`

const SIGNED =
  '#tgWebAppData=' +
  encodeURIComponent('query_id=1&user=%7B%22id%22%3A1%7D&auth_date=1&hash=abc')

const REPORT = 'Разобрал заявки по контрактам и созвонился с ПССИ Ош'

const STATE = {
  employee: { fullName: 'Иван Иванов' },
  today: {
    day: '2026-09-22',
    report: null,
    reportFormat: 'text',
    editedByAdmin: false,
  },
}

/** Подменяет SDK и API; возвращает пути всех запросов страницы. */
async function stub(page: Page): Promise<string[]> {
  const requested: string[] = []
  page.on('request', (request) => {
    requested.push(new URL(request.url()).pathname)
  })

  await page.route(SDK_URL, (route) =>
    route.fulfill({ contentType: 'application/javascript', body: SDK_STUB }),
  )
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/kpd/state') return route.fulfill({ json: STATE })
    if (path === '/api/kpd/report') {
      return route.fulfill({ json: { ...STATE.today, report: REPORT } })
    }
    return route.fulfill({ status: 404, json: {} })
  })
  return requested
}

test('should_open_report_form_from_its_own_entry', async ({ page }) => {
  const requested = await stub(page)

  await page.goto('/kpd' + SIGNED)

  await expect(
    page.getByRole('heading', { name: 'КПД за сегодня' }),
  ).toBeVisible()
  await expect(page.getByRole('textbox')).toBeVisible()

  // Админка на старте спрашивает сессию (/api/auth/me) — Mini App нет:
  // личность подтверждает подпись Telegram.
  const api = [...new Set(requested.filter((path) => path.startsWith('/api/')))]
  expect(api).toEqual(['/api/kpd/state'])

  // Dev-сервер отдаёт модули поштучно, и видно, что страница не тянет чужих
  // страниц. Протечка сюда любой из них и есть вернувшаяся медлительность.
  const pages = requested.filter((path) => path.startsWith('/src/pages/'))
  expect(pages.length).toBeGreaterThan(0)
  expect(pages.filter((path) => !path.startsWith('/src/pages/kpd/'))).toEqual(
    [],
  )
})

// Человек пришёл из чата написать КПД: отправил — увидел подтверждение —
// вернулся в чат. Погасшая кнопка этого не говорила.
test('should_confirm_the_saved_report_and_close_itself', async ({ page }) => {
  await stub(page)

  await page.goto('/kpd' + SIGNED)
  await page.getByRole('textbox').fill(REPORT)
  await page.getByRole('button', { name: 'Отправить' }).click()

  await expect(page.getByRole('heading', { name: 'КПД сохранён' })).toBeVisible()
  await expect(page.getByText(/сегодня в \d{2}:\d{2}/)).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => window.__kpdClosed === true))
    .toBe(true)
})

test('should_ask_to_open_from_bot_when_opened_without_signature', async ({
  page,
}) => {
  await stub(page)

  await page.goto('/kpd')

  await expect(
    page.getByRole('heading', { name: 'Не удалось открыть' }),
  ).toBeVisible()
  await expect(
    page.getByText('Откройте приложение из бота — так Telegram подтвердит, кто вы.'),
  ).toBeVisible()
})
