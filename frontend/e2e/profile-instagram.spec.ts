import { test, expect, type Page } from '@playwright/test'

// Видимость Instagram переехала из модалки правки прямо в карточку профиля, а
// сам профиль — в сайдбар. Проверяется и то, и другое: пункт меню ведёт на
// страницу, переключатель виден без единого клика и сохраняется сам.
const ACCOUNT = {
  id: 42,
  username: 'ivanov',
  fullName: 'Иванов Иван Иванович',
  pssiName: 'Центральный аппарат',
  position: 'Главный специалист',
  pin: '20910200300383',
  birthDate: '2003-10-09',
  telegramUsername: 'ivan_tg',
  telegramChatId: '123456789',
  phone: '+996509311322',
  isActive: true,
  showsInstagram: true,
  hasAvatar: false,
  isSubscribed: null,
  subscriptionCheckedAt: null,
  createdAt: '2026-06-04T10:00:00.000Z',
  updatedAt: '2026-06-04T10:00:00.000Z',
}

async function stubApi(page: Page): Promise<{ patches: unknown[] }> {
  const patches: unknown[] = []
  // Заглушка помнит правку: иначе перезапрос карточки после PATCH возвращал бы
  // прежнее значение, и проверять было бы нечего.
  let showsInstagram = true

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
    (url) => url.pathname === '/api/users/me',
    (route) =>
      route.fulfill({
        json: {
          id: 5,
          username: 'ivanov',
          role: 'user',
          roleName: 'Сотрудник',
          isSuperuser: false,
          createdAt: '2026-06-04T10:00:00.000Z',
        },
      }),
  )
  await page.route(
    (url) => url.pathname === '/api/accounts/me',
    async (route) => {
      if (route.request().method() === 'PATCH') {
        const body = route.request().postDataJSON() as { showsInstagram?: boolean }
        patches.push(body)
        if (body.showsInstagram !== undefined) showsInstagram = body.showsInstagram
        await route.fulfill({ json: { ...ACCOUNT, showsInstagram } })
        return
      }
      await route.fulfill({ json: { ...ACCOUNT, showsInstagram } })
    },
  )

  return { patches }
}

test('profile page carries the Instagram toggle and lives in the sidebar', async ({
  page,
}) => {
  const { patches } = await stubApi(page)
  await page.goto('/')

  // Свой профиль — обычный пункт навигации, а не только меню под аватаркой.
  await page.getByRole('link', { name: 'Мой профиль' }).click()
  await expect(page).toHaveURL(/\/profile$/)

  // Переключатель виден сразу, ничего открывать не нужно.
  const toggle = page.getByRole('switch', { name: /Показывать мой Instagram/ })
  await expect(toggle).toBeVisible()
  await expect(toggle).toBeChecked()

  await page.screenshot({
    path: 'e2e/screenshots/profile-instagram.png',
    fullPage: true,
  })

  await toggle.click()
  await expect.poll(() => patches).toEqual([{ showsInstagram: false }])
  await expect(toggle).not.toBeChecked()

  // И в форме правки его больше нет — источник один.
  await page.getByRole('button', { name: /Редактировать/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByRole('switch', { name: /Показывать мой Instagram/ }),
  ).toHaveCount(0)
})
