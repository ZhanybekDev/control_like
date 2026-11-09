import { test, expect } from '@playwright/test'

test('unauthenticated visit lands on the SSI login page', async ({ page }) => {
  // Root is auth-gated, so it redirects to /login when signed out.
  await page.goto('/')
  await expect(page).toHaveTitle('SSI')
  // Вход — по номеру телефона: «+996» стоит отдельно, поле — «(XXX) XX-XX-XX».
  await expect(page.getByLabel('Телефон')).toBeVisible()
})
