import { test, expect } from '@playwright/test'

test('unauthenticated visit lands on the nod login page', async ({ page }) => {
  // Root is auth-gated, so it redirects to /login when signed out.
  await page.goto('/')
  await expect(page).toHaveTitle('nod')
  await expect(page.getByLabel(/логин|username/i)).toBeVisible()
})
