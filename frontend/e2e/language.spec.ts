import { test, expect, type Page } from '@playwright/test'

// Переключатель языка в шапке: интерфейс переключается сразу, выбор переживает
// перезагрузку и уходит в карточку сотрудника — по ней бот решает, на каком
// языке писать.
const ACCOUNT = {
  id: 42,
  username: 'ivanov',
  fullName: 'Иванов Иван',
  pssiName: 'Центральный аппарат',
  position: 'Главный специалист',
  pin: null,
  birthDate: null,
  telegramUsername: null,
  telegramChatId: null,
  phone: '+996509311322',
  isActive: true,
  showsInstagram: true,
  language: 'ru',
  hasAvatar: false,
  isSubscribed: null,
  subscriptionCheckedAt: null,
  createdAt: '2026-06-04T10:00:00.000Z',
  updatedAt: '2026-06-04T10:00:00.000Z',
}

async function stubApi(page: Page): Promise<{ patches: unknown[] }> {
  const patches: unknown[] = []
  let language = 'ru'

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
          username: 'ivanov',
          role: 'user',
          roleName: 'Сотрудник',
          permissions: [],
          isSuperuser: false,
          mustChangePassword: false,
          mustSetPin: false,
          missingProfile: [],
        },
      }),
  )
  await page.route(
    (url) => url.pathname === '/api/accounts/me',
    async (route) => {
      if (route.request().method() === 'PATCH') {
        const body = route.request().postDataJSON() as { language?: string }
        patches.push(body)
        if (body.language !== undefined) language = body.language
        await route.fulfill({ json: { ...ACCOUNT, language } })
        return
      }
      await route.fulfill({ json: { ...ACCOUNT, language } })
    },
  )

  return { patches }
}

test.describe('language switcher', () => {
  test('switches the interface and stores the choice', async ({ page }) => {
    const { patches } = await stubApi(page)
    await page.goto('/')

    // Русский по умолчанию.
    await expect(page.getByRole('link', { name: 'Мой профиль' })).toBeVisible()

    await page.getByRole('button', { name: 'Язык интерфейса' }).click()
    await page.getByRole('menuitem', { name: 'Кыргызча' }).click()

    // Меню переехало на кыргызский без перезагрузки.
    await expect(page.getByRole('link', { name: 'Менин профилим' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Башкы бет' })).toBeVisible()

    // И выбор уехал в карточку — иначе бот продолжил бы писать по-русски.
    await expect.poll(() => patches).toEqual([{ language: 'ky' }])

    await page.screenshot({ path: 'e2e/screenshots/language-ky.png', fullPage: true })

    // Переживает перезагрузку.
    await page.reload()
    await expect(page.getByRole('link', { name: 'Менин профилим' })).toBeVisible()
  })

  test('keeps the login page usable in kyrgyz', async ({ page }) => {
    await page.route(
      (url) => url.pathname.startsWith('/api/'),
      (route) => route.fulfill({ status: 401, json: { message: 'Unauthorized' } }),
    )
    await page.addInitScript(() =>
      window.localStorage.setItem('control-like:language', 'ky'),
    )
    await page.goto('/login')

    await expect(page.getByRole('button', { name: 'Кирүү' })).toBeVisible()
    await expect(page.getByText('Улантуу үчүн кириңиз.')).toBeVisible()

    await page.screenshot({ path: 'e2e/screenshots/language-login-ky.png' })
  })
})
