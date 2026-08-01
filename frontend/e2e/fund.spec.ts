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

async function stubApi(page: Page, { configured = true } = {}) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: { id: 1, username: 'admin', role: 'admin', mustChangePassword: false },
    }),
  )
  await page.route('**/api/accounts/me', (route) =>
    route.fulfill({ json: ACCOUNTS[0] }),
  )
  await page.route('**/api/accounts', (route) =>
    route.fulfill({ json: ACCOUNTS }),
  )
  await page.route('**/api/fund/settings', (route) =>
    route.fulfill({ json: configured ? { amount: 500, hasQr: true } : null }),
  )
  await page.route('**/api/fund/contributions**', (route) =>
    route.fulfill({
      json: [
        { id: 10, accountId: 1, paidAt: '2026-08-03T09:12:00Z', hasReceipt: true },
      ],
    }),
  )
  // Остальные плитки дашборда — пустые ответы, они не предмет этого теста.
  await page.route('**/api/instagram/status', (route) =>
    route.fulfill({ json: { status: 'ok' } }),
  )
  await page.route('**/api/monitoring/posts', (route) =>
    route.fulfill({ json: [] }),
  )
  await page.route('**/api/scraper/tasks', (route) => route.fulfill({ json: [] }))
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
