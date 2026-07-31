import { test, expect, type Page } from '@playwright/test'

// Визуальная проверка календаря. Сессия и данные подставляются на сетевом
// уровне Playwright — приложение не знает, что перед ним заглушка, и рендерит
// ровно тот же код, что и в бою. Это позволяет посмотреть вёрстку, не имея
// пароля от локального аккаунта (вход в приложении — только по ПИН).
const CENTRAL = 'Центральный аппарат'

function person(
  id: number,
  fullName: string,
  birthDate: string | null,
  pssiName = CENTRAL,
) {
  return {
    id,
    username: `user${id}`,
    fullName,
    pssiName,
    position: 'Специалист',
    pin: null,
    birthDate,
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

const ME = person(99, 'Смотрящий Сергей', '1985-05-05')

const ACCOUNTS = [
  ME,
  person(1, 'Каныбек уулу Жаныбек', '1990-07-31'),
  person(2, 'Кубатбеков Мелисбек', '1988-08-01'),
  person(3, 'Канышай Жолдошова', '1980-08-03'),
  person(4, 'Мавланова Гульсара', '1989-07-08'),
  person(5, 'Кундузова Омуркан', '1990-07-15'),
  person(6, 'Болотов Актан', '2000-07-24'),
  person(7, 'Абдиев Азамат', '1992-07-15'),
  person(8, 'Курманалиева Гульнура', '2000-02-29'),
  person(9, 'Эсенкулов Айбек', '2001-11-12'),
  // Соседнее подразделение — в календарь попадать не должно.
  person(10, 'Ошский Октябрь', '1991-07-20', 'ПССИ Ош'),
]

async function stubApi(page: Page) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: { id: 1, username: 'viewer', role: 'user', mustChangePassword: false },
    }),
  )
  await page.route('**/api/accounts/me', (route) => route.fulfill({ json: ME }))
  await page.route('**/api/accounts', (route) =>
    route.fulfill({ json: ACCOUNTS }),
  )
}

test.describe('birthday calendar', () => {
  test.beforeEach(async ({ page }) => {
    await stubApi(page)
  })

  test('month view renders the grid, the marked days and the month panel', async ({
    page,
  }) => {
    await page.goto('/calendar')

    await expect(
      page.getByRole('heading', { name: 'Календарь' }),
    ).toBeVisible()
    await expect(page.getByText(`Дни рождения коллег по ПССИ «${CENTRAL}».`)).toBeVisible()

    // Дни с событиями помечены; соседнее ПССИ не показывается.
    await expect(page.locator('[data-event-day="true"]').first()).toBeVisible()
    await expect(page.getByText('Ошский')).toHaveCount(0)

    await page.screenshot({
      path: 'e2e/screenshots/calendar-month.png',
      fullPage: true,
    })
  })

  test('year view shows twelve months and drills into one', async ({ page }) => {
    await page.goto('/calendar')

    await page.getByRole('tab', { name: 'Год' }).click()
    await expect(
      page.getByRole('button', { name: /дней рождения:/ }),
    ).toHaveCount(12)

    await page.screenshot({
      path: 'e2e/screenshots/calendar-year.png',
      fullPage: true,
    })

    await page.getByRole('button', { name: /^Ноябрь/ }).click()
    await expect(page.getByRole('tab', { name: 'Месяц' })).toHaveAttribute(
      'data-state',
      'active',
    )
    await expect(page.getByText(/^Ноябрь \d{4}$/)).toBeVisible()
  })

  test('layout holds on a narrow viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/calendar')

    await expect(
      page.getByRole('heading', { name: 'Календарь' }),
    ).toBeVisible()

    // Страница не должна скроллиться вбок на мобильном.
    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(overflows).toBe(false)

    await page.screenshot({
      path: 'e2e/screenshots/calendar-mobile.png',
      fullPage: true,
    })
  })
})
