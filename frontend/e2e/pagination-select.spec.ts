import { test, expect, type Page } from '@playwright/test'

// Селект «Показывать по» в подвале таблицы внутри диалога «Заявки»: он стоит у
// самого низа окна диалога, и список вариантов раскрывался вниз — за край
// диалога, на затемнённый фон. Проверяется, что теперь он открывается вверх и
// остаётся внутри.
const CENTRAL = 'Центральный аппарат'

function submission(id: number) {
  return {
    id,
    fullName: `Заявитель Заявителевич ${id}`,
    whatsapp: '+996700000000',
    pssiName: CENTRAL,
    position: 'Сотрудник',
    pin: null,
    birthDate: null,
    telegramUsername: null,
    instagramUsername: `applicant${id}`,
    status: 'pending',
    createdAt: '2026-09-01T10:00:00.000Z',
    updatedAt: '2026-09-01T10:00:00.000Z',
  }
}

// Много заявок — диалог вырастает во весь экран, и его подвал оказывается у
// нижнего края: та самая обстановка, где список вылезал наружу.
const SUBMISSIONS = Array.from({ length: 380 }, (_, index) => submission(index + 1))

async function stubApi(page: Page) {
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
    (url) => url.pathname === '/api/submissions',
    (route) => route.fulfill({ json: SUBMISSIONS }),
  )
}

test.describe('rows-per-page select', () => {
  test.beforeEach(async ({ page }) => {
    await stubApi(page)
  })

  test('opens upwards and stays inside the dialog', async ({ page }) => {
    await page.goto('/accounts')
    await page.getByRole('button', { name: /Заявки/ }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    const trigger = dialog.getByRole('combobox', {
      name: 'Количество строк на странице',
    })
    await trigger.scrollIntoViewIfNeeded()
    await trigger.click()

    const list = page.getByRole('listbox', { name: 'Количество строк на странице' })
    await expect(list).toBeVisible()

    const listBox = await list.boundingBox()
    const triggerBox = await trigger.boundingBox()
    const dialogBox = await dialog.boundingBox()
    expect(listBox).not.toBeNull()
    expect(triggerBox).not.toBeNull()
    expect(dialogBox).not.toBeNull()

    // Список выше поля…
    expect((listBox?.y ?? 0) + (listBox?.height ?? 0)).toBeLessThanOrEqual(
      (triggerBox?.y ?? 0) + 1,
    )
    // …и целиком внутри диалога и окна.
    expect(listBox?.y ?? 0).toBeGreaterThanOrEqual((dialogBox?.y ?? 0) - 1)
    expect((listBox?.y ?? 0) + (listBox?.height ?? 0)).toBeLessThanOrEqual(
      (dialogBox?.y ?? 0) + (dialogBox?.height ?? 0) + 1,
    )
    await expect(list).toBeInViewport()

    await page.screenshot({
      path: 'e2e/screenshots/pagination-select.png',
    })

    // И он по-прежнему работает: 50 строк на страницу.
    await page.getByRole('option', { name: '50' }).click()
    await expect(dialog.getByText('1–50 из 380')).toBeVisible()
  })
})
