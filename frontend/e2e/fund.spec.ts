import { test, expect, type Page } from '@playwright/test'

// Как и в календаре: сессия и данные подставляются на сетевом уровне, поэтому
// страницу можно посмотреть без пароля (вход в приложении только по ПИН).
const CENTRAL = 'Центральный аппарат'

function person(id: number, fullName: string, pssiName = CENTRAL) {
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

const ME = person(1, 'Смотрящий Сергей')
const ACCOUNTS = [
  ME,
  person(2, 'Каныбек уулу Жаныбек'),
  person(3, 'Мавланова Гульсара'),
  person(4, 'Болотов Актан'),
  person(5, 'Кундузова Омуркан'),
  person(6, 'Ошский Октябрь', 'ПССИ Ош'),
]

async function stubApi(page: Page, { configured = true } = {}) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: { id: 1, username: 'viewer', role: 'user', mustChangePassword: false },
    }),
  )
  await page.route('**/api/accounts/me', (route) => route.fulfill({ json: ME }))
  await page.route('**/api/accounts', (route) =>
    route.fulfill({ json: ACCOUNTS }),
  )
  await page.route('**/api/fund/settings', (route) =>
    route.fulfill({
      json: configured ? [{ pssiName: CENTRAL, amount: 500, hasQr: true }] : [],
    }),
  )
  await page.route('**/api/fund/contributions**', (route) =>
    route.fulfill({
      json: [
        { id: 10, accountId: 2, paidAt: '2026-08-03T09:12:00Z', hasReceipt: true },
        { id: 11, accountId: 3, paidAt: '2026-08-04T14:40:00Z', hasReceipt: true },
      ],
    }),
  )
}

test.describe('fund collection', () => {
  test('shows who paid and who has not, scoped to the own unit', async ({
    page,
  }) => {
    await stubApi(page)
    await page.goto('/fund')

    await expect(page.getByRole('heading', { name: 'Сбор' })).toBeVisible()
    await expect(page.getByText(/500 сом с человека/)).toBeVisible()

    await expect(page.getByText('Каныбек уулу Жаныбек')).toBeVisible()
    await expect(page.getByText('Болотов Актан')).toBeVisible()
    // Соседнее подразделение в сбор не попадает.
    await expect(page.getByText('Ошский Октябрь')).toHaveCount(0)

    await page.screenshot({ path: 'e2e/screenshots/fund.png', fullPage: true })
  })

  test('explains an unconfigured unit instead of showing empty lists', async ({
    page,
  }) => {
    await stubApi(page, { configured: false })
    await page.goto('/fund')

    await expect(page.getByText(/ещё не настроен/)).toBeVisible()
  })

  test('layout holds on a narrow viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await stubApi(page)
    await page.goto('/fund')

    await expect(page.getByRole('heading', { name: 'Сбор' })).toBeVisible()

    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(overflows).toBe(false)

    await page.screenshot({
      path: 'e2e/screenshots/fund-mobile.png',
      fullPage: true,
    })
  })
})
