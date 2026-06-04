import { test, expect } from '@playwright/test'

test('home renders header and brand', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Control Like' })).toBeVisible()
})
