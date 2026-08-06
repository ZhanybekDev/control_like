import { test, expect, type Page } from '@playwright/test'

// Сбор живёт плиткой на admin-only дашборде мониторинга, поэтому сессия
// подставляется с ролью admin. Данные — на сетевом уровне, как в календаре.
function person(id: number, fullName: string, pssiName = 'Центральный аппарат') {
  return {
    id,
    username: `user${id}`,
    fullName,
    pssiName,
    position: 'Специалист',
    pin: null,
    birthDate: null,
    telegramUsername: null,
    phone: '+996700000000',
    isActive: true,
    role: 'user',
    hasAvatar: false,
    isSubscribed: null,
    subscriptionCheckedAt: null,
    createdAt: '',
    updatedAt: '',
  }
}

const ACCOUNTS = [
  person(1, 'Каныбек уулу Жаныбек'),
  person(2, 'Мавланова Гульсара'),
  person(3, 'Болотов Актан'),
  person(4, 'Ошский Октябрь', 'ПССИ Ош'),
]

// Однопиксельный PNG вместо байтов QR: без него превью в редакторе рисуется
// «битой картинкой» и попадает такой на скриншот проверки.
const QR_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

// Один перехватчик на весь /api, а не набор точечных маршрутов. Причина: любой
// незастабленный запрос уходил бы через прокси в локальный бэкенд, возвращал 401
// и выбрасывал страницу на логин — тест падал или проходил в зависимости от
// того, поднят ли бэкенд. Диспетчеризация по URL здесь же снимает и вопрос о
// порядке срабатывания правил Playwright.
async function stubApi(page: Page, { configured = true } = {}) {
  // Предикат по началу пути, а не glob '**/api/**': тот совпадал бы и с
  // модулями самого Vite вроде /src/shared/api/index.ts, и приложение вместо
  // кода получало бы JSON.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const path = new URL(route.request().url()).pathname

      if (path.endsWith('/auth/me')) {
        return route.fulfill({
          json: {
            id: 1,
            username: 'admin',
            role: 'admin',
            mustChangePassword: false,
          },
        })
      }
      if (path.endsWith('/accounts/me')) return route.fulfill({ json: ACCOUNTS[0] })
      if (path.endsWith('/accounts')) return route.fulfill({ json: ACCOUNTS })
      if (path.endsWith('/fund/settings/qr')) {
        return route.fulfill({ body: QR_PNG, contentType: 'image/png' })
      }
      if (path.endsWith('/fund/settings')) {
        return route.fulfill({
          json: configured ? { amount: 500, hasQr: true } : null,
        })
      }
      if (path.endsWith('/fund/contributions')) {
        return route.fulfill({
          json: [
            {
              id: 10,
              accountId: 1,
              paidAt: '2026-08-03T09:12:00Z',
              hasReceipt: true,
            },
          ],
        })
      }
      if (path.endsWith('/instagram/status')) {
        return route.fulfill({ json: { status: 'ok' } })
      }
      // Остальные плитки дашборда не предмет этого теста.
      return route.fulfill({ json: [] })
    },
  )
}

test.describe('fund collection tile', () => {
  test('shows the shared amount on the monitoring dashboard', async ({
    page,
  }) => {
    await stubApi(page)
    await page.goto('/monitoring')

    const tile = page.getByText('Сбор на дни рождения').first()
    await expect(tile).toBeVisible()
    await expect(page.getByText('сом с человека')).toBeVisible()

    await page.screenshot({
      path: 'e2e/screenshots/fund-tile.png',
      fullPage: true,
    })
  })

  test('opens the panel with both lists', async ({ page }) => {
    await stubApi(page)
    await page.goto('/monitoring')

    await page.getByRole('button', { name: /Сбор на дни рождения/ }).click()

    await expect(
      page.getByRole('heading', { name: /^Скинулись/ }),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: /^Не скинулись/ }),
    ).toBeVisible()
    // Сбор общий — в списке есть и сотрудник другого подразделения.
    await expect(page.getByText('Ошский Октябрь')).toBeVisible()

    // Модалка открывается с анимацией — иначе скриншот ловит её на полпути.
    await page.waitForTimeout(400)
    await page.screenshot({
      path: 'e2e/screenshots/fund-panel.png',
      fullPage: true,
    })
  })

  test('marks the collection as not configured when no amount is set', async ({
    page,
  }) => {
    await stubApi(page, { configured: false })
    await page.goto('/monitoring')

    await expect(page.getByText('не настроен')).toBeVisible()
  })
})
