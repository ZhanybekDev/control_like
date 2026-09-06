import { test, expect, type Page } from '@playwright/test'

// Визуальная проверка панели фильтров на странице «Пользователи». Сессия и
// список сотрудников подставляются на сетевом уровне Playwright: вход в
// приложении только по ПИН, локального пароля у проверки нет, а рендерится при
// этом ровно боевой код.
const CENTRAL = 'Центральный аппарат'

function person(
  id: number,
  fullName: string,
  pssiName: string,
  position: string | null,
) {
  return {
    id,
    username: `user${id}`,
    fullName,
    pssiName,
    position,
    pin: null,
    birthDate: '1990-07-31',
    telegramUsername: null,
    telegramChatId: null,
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
  person(1, 'Асанов Асан', CENTRAL, 'Главный специалист'),
  person(2, 'Бакиев Бакыт', CENTRAL, 'Ведущий специалист'),
  person(3, 'Кубатова Айгуль', CENTRAL, 'Делопроизводитель'),
  person(4, 'Мамытов Марат', CENTRAL, 'Судебный исполнитель'),
  person(5, 'Ниязов Нияз', 'ПССИ Нарын', 'Судебный исполнитель'),
  person(6, 'Осмонова Осмон', 'ПССИ Нарын', 'Специалист'),
  person(7, 'Жээнбеков Жээнбек', 'ПССИ Ош', 'Старший судебный исполнитель'),
  person(8, 'Токтогулова Токто', 'ПССИ Ош', null),
  // Хвост из однотипных сотрудников центрального аппарата — чтобы страница
  // была длиннее экрана и закрепление панели было чем проверить.
  ...Array.from({ length: 24 }, (_, index) =>
    person(100 + index, `Сотрудник Сотрудникович ${index + 1}`, CENTRAL, 'Сотрудник'),
  ),
]

// Радио спрятано визуально (`sr-only`) — человек попадает по строке списка, и
// тест повторяет именно это. Клик по самому input Playwright справедливо
// отвергает: поверх него лежит подпись.
async function pickPosition(page: Page, name: RegExp): Promise<void> {
  await page.locator('label').filter({ hasText: name }).click()
  await expect(page.getByRole('radio', { name })).toBeChecked()
}

async function stubApi(page: Page) {
  // Роуты заданы предикатом по пути, а не glob-ом: под `**/api/roles**` попали
  // бы и исходники Vite вроде `/src/entities/role/api/roles-api.ts`, и страница
  // осталась бы без модулей — пустой белый экран вместо ошибки.
  //
  // Заглушка-основание идёт первой (Playwright пробует роуты с последнего
  // зарегистрированного): страница тянет ещё заявки и роли, а любой 401 от
  // живого бэкенда выкидывает на /login.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => route.fulfill({ json: [] }),
  )
  await page.route(
    (url) => url.pathname === '/api/auth/me',
    (route) =>
      route.fulfill({
        json: {
          id: 1,
          username: 'viewer',
          role: 'admin',
          roleName: 'Администратор',
          permissions: [],
          isSuperuser: true,
          mustChangePassword: false,
          mustSetPin: false,
          missingProfile: [],
        },
      }),
  )
  await page.route(
    (url) => url.pathname === '/api/accounts',
    (route) => route.fulfill({ json: ACCOUNTS }),
  )
  await page.route(
    (url) => url.pathname === '/api/accounts/me',
    (route) => route.fulfill({ json: ACCOUNTS[0] }),
  )
}

test.describe('accounts filters', () => {
  test.beforeEach(async ({ page }) => {
    await stubApi(page)
  })

  test('opens on the central office and narrows by position', async ({ page }) => {
    await page.goto('/accounts')

    await expect(page.getByRole('heading', { name: 'Пользователи' })).toBeVisible()
    // Умолчание — центральный аппарат: четверо своих, чужие районы не видны.
    await expect(page.getByRole('combobox', { name: 'Район (ПССИ)' })).toHaveText(
      CENTRAL,
    )
    await expect(page.getByRole('cell', { name: 'Асанов Асан' })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Ниязов Нияз' })).toHaveCount(0)
    await expect(page.getByRole('radio', { name: /Все должности/ })).toBeChecked()

    await page.screenshot({
      path: 'e2e/screenshots/accounts-filters.png',
      fullPage: true,
    })

    await pickPosition(page, /Делопроизводитель/)
    await expect(page.getByRole('cell', { name: 'Кубатова Айгуль' })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Асанов Асан' })).toHaveCount(0)

    await page.screenshot({
      path: 'e2e/screenshots/accounts-filters-position.png',
      fullPage: true,
    })
  })

  test('keeps the last choice after a reload', async ({ page }) => {
    await page.goto('/accounts')

    await page.getByRole('combobox', { name: 'Район (ПССИ)' }).click()
    await page.getByRole('option', { name: /^ПССИ Нарын/ }).click()
    await expect(page.getByRole('cell', { name: 'Ниязов Нияз' })).toBeVisible()

    await page.reload()

    await expect(page.getByRole('combobox', { name: 'Район (ПССИ)' })).toHaveText(
      'ПССИ Нарын',
    )
    await expect(page.getByRole('cell', { name: 'Ниязов Нияз' })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Асанов Асан' })).toHaveCount(0)
  })

  test('keeps the panel pinned while the table scrolls', async ({ page }) => {
    await page.goto('/accounts')

    // Геометрию меряем по видимой строке списка: сам input спрятан `sr-only`,
    // у него ни размера, ни места на экране.
    const panel = page.locator('label').filter({ hasText: /Все должности/ })
    await expect(panel).toBeVisible()

    // Первая прокрутка ещё двигает панель — до тех пор, пока она не упрётся в
    // шапку; закрепление проверяется на второй, когда двигаться уже некуда.
    await page.mouse.wheel(0, 1200)
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(400)
    const pinned = await panel.boundingBox()

    await page.mouse.wheel(0, 1200)
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(800)
    const after = await panel.boundingBox()

    expect(pinned).not.toBeNull()
    expect(after).not.toBeNull()
    expect(Math.abs((after?.y ?? 0) - (pinned?.y ?? 0))).toBeLessThan(2)
    await expect(panel).toBeInViewport()

    // И не заехала под шапку: она тоже sticky и рисуется поверх.
    const headerBottom = await page
      .locator('header')
      .first()
      .evaluate((element) => element.getBoundingClientRect().bottom)
    const cardTop = await page
      .getByText('Фильтры', { exact: true })
      .evaluate((element) => element.getBoundingClientRect().top)
    expect(cardTop).toBeGreaterThanOrEqual(headerBottom)

    await page.screenshot({
      path: 'e2e/screenshots/accounts-filters-pinned.png',
    })
  })

  test('layout holds on a narrow viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/accounts')

    await expect(page.getByRole('heading', { name: 'Пользователи' })).toBeVisible()

    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(overflows).toBe(false)

    await page.screenshot({
      path: 'e2e/screenshots/accounts-filters-mobile.png',
      fullPage: true,
    })
  })
})
