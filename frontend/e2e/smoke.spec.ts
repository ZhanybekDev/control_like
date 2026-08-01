import { test, expect } from '@playwright/test'

test('unauthenticated visit lands on the SSI login page', async ({ page }) => {
  // Root is auth-gated, so it redirects to /login when signed out.
  await page.goto('/')
  await expect(page).toHaveTitle('SSI')
  // Login is by PIN only — there is no username field (see auth.service:
  // "There is no username login path").
  await expect(page.getByLabel('ПИН')).toBeVisible()
})
