import { test, expect, type Page } from '@playwright/test'

// Карта выездов на подменённых данных. Сессия, выезды и тайлы подставляются на
// сетевом уровне Playwright, а рендерится боевой код с настоящим Leaflet.
//
// Тайлы OpenStreetMap не запрашиваются никогда: политика OSM запрещает
// гонять их ботом, поэтому каждый запрос к tile.openstreetmap.org получает
// прозрачный PNG 1×1. То же правило — для любой автоматической проверки карты.
const TILE_HOST = 'tile.openstreetmap.org'
const BLANK_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

const DAY = '2026-11-18'
const XSS_NAME = '<img src=x onerror="window.__xss=1">'

function visit(id: string, over: Record<string, unknown>) {
  return {
    id,
    workDate: DAY,
    startedAt: `${DAY}T05:00:00.000Z`,
    caseId: 1,
    caseNumber: `А-${id}`,
    caseClosedAt: null,
    region: 'Бишкек',
    locality: 'Бишкек',
    street: 'Чуй 1',
    latitude: 42.8746,
    longitude: 74.5698,
    accuracyM: 15,
    durationMs: 12_000,
    sizeBytes: 1_000_000,
    mediaDeletedAt: null,
    accountId: 1,
    fullName: 'Асанов Асан',
    pssiName: 'ПССИ Октябрьского района',
    ...over,
  }
}

// Два выезда в Бишкеке в ~300 м друг от друга (на всю страну — один кластер),
// один в Оше и один в Нарыне — у последнего ФИО с разметкой.
const VISITS = [
  visit('1', { fullName: 'Асанов Асан' }),
  visit('2', { latitude: 42.8771, longitude: 74.5721, fullName: 'Бекова Айгуль', startedAt: `${DAY}T06:00:00.000Z` }),
  visit('3', { region: 'Ошская область', locality: 'Ош', latitude: 40.5283, longitude: 72.7985, fullName: 'Осмонов Эркин' }),
  visit('4', { region: 'Нарынская область', locality: 'Нарын', latitude: 41.4287, longitude: 75.9911, fullName: XSS_NAME }),
]

// Порядок полигонов — как в kyrgyzstan-regions.geo.json.
const NARYN_PATH_INDEX = 2

async function stubNetwork(page: Page) {
  // Роуты — предикатом по пути, а не glob-ом: под `**/api/video-reports**`
  // попали бы и исходники Vite из `src/entities/video-report/api/`.
  //
  // Заглушка-основание идёт первой (Playwright пробует роуты с последнего
  // зарегистрированного): любой 401 от живого бэкенда выкинул бы на /login.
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
          role: 'boss',
          roleName: 'Руководитель',
          permissions: ['videoReports.view'],
          isSuperuser: false,
          mustChangePassword: false,
          missingProfile: [],
        },
      }),
  )
  await page.route(
    (url) => url.pathname === '/api/video-reports/map',
    (route) => route.fulfill({ json: { day: DAY, items: VISITS } }),
  )
  await page.route(
    (url) => url.hostname === TILE_HOST,
    (route) => route.fulfill({ contentType: 'image/png', body: BLANK_PNG }),
  )
}

test.describe('visits map', () => {
  // Часы страницы не подменяются: анимации Leaflet (`flyTo`) идут по
  // `Date.now()` и с замороженным временем не закончились бы. Какой день
  // спросила страница, неважно — заглушка отвечает днём данных, а заголовок
  // панели берётся из ответа.
  test.beforeEach(async ({ page }) => {
    await stubNetwork(page)
  })

  test('shows the regions, a cluster and the attribution', async ({ page }) => {
    await page.goto('/activity')

    await expect(page.getByRole('tab', { name: 'Карта выездов', selected: true })).toBeVisible()
    await expect(page.locator('path.visits-map-region')).toHaveCount(8)
    await expect(page.locator('.visits-map-cluster', { hasText: /^2$/ })).toBeVisible()
    await expect(page.getByRole('complementary').getByText('Выездов за день: 4')).toBeVisible()

    const attribution = page.locator('.leaflet-control-attribution')
    await expect(attribution.getByRole('link', { name: 'участники OpenStreetMap' })).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/copyright',
    )
    await expect(attribution.getByRole('link', { name: 'CC BY 3.0 IGO' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by/3.0/igo/',
    )
    await expect(attribution).toContainText('упрощено')

    // На широком экране легенда — поверх карты, в её правом верхнем углу.
    const map = await page.getByRole('region', { name: 'Карта выездов за день' }).boundingBox()
    const legend = await page.getByText('Выездов за день', { exact: true }).boundingBox()
    expect(map).not.toBeNull()
    expect(legend).not.toBeNull()
    expect(legend!.y).toBeLessThan(map!.y + map!.height / 2)
    expect(legend!.x).toBeGreaterThan(map!.x + map!.width / 2)

    await page.screenshot({ path: 'e2e/screenshots/visits-map.png', fullPage: true })
  })

  test('zooms into a cluster until its visits split', async ({ page }) => {
    await page.goto('/activity?tab=map')

    const points = page.locator('path.visits-map-point')
    await expect(points).toHaveCount(2)
    await page.locator('.visits-map-cluster', { hasText: /^2$/ }).click()

    await expect(points).toHaveCount(2)
    await expect(page.locator('.visits-map-cluster')).toHaveCount(0)
  })

  test('selects a region and a point, and shows a marked-up name as text', async ({ page }) => {
    const dialogs: string[] = []
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message())
      void dialog.dismiss()
    })
    await page.goto('/activity?tab=map')
    await expect(page.locator('path.visits-map-region')).toHaveCount(8)

    // Клик по полигону — событием на самом пути: центр рамки невыпуклой
    // области может оказаться над соседней.
    await page.locator('path.visits-map-region').nth(NARYN_PATH_INDEX).dispatchEvent('click')

    const panel = page.getByRole('complementary')
    await expect(panel.getByRole('heading', { name: 'Нарынская область' })).toBeVisible()
    await expect(panel.getByRole('button', { name: /Все области/ })).toBeVisible()
    await expect(panel.getByText(XSS_NAME)).toBeVisible()

    // Только точки этой области.
    const point = page.locator('path.visits-map-point')
    await expect(point).toHaveCount(1)
    await point.hover()
    const tooltip = page.locator('.leaflet-tooltip', { hasText: XSS_NAME })
    await expect(tooltip).toBeVisible()
    await expect(tooltip.locator('img')).toHaveCount(0)

    await point.dispatchEvent('click')
    const card = panel.getByRole('article')
    await expect(card.getByText(XSS_NAME)).toBeVisible()
    await expect(card.getByText('Дело № А-4')).toBeVisible()
    await expect(card.getByRole('link', { name: /Открыть на карте \(±15 м\)/ })).toBeVisible()

    expect(await page.evaluate(() => (window as Window & { __xss?: number }).__xss)).toBeUndefined()
    expect(dialogs).toEqual([])
  })
})

test.describe('visits map on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test.beforeEach(async ({ page }) => {
    await stubNetwork(page)
  })

  // В углу узкой карты легенда закрывала бы восток страны и его кластеры —
  // на телефоне она под картой.
  test('puts the legend under the map', async ({ page }) => {
    await page.goto('/activity?tab=map')
    await expect(page.locator('path.visits-map-region')).toHaveCount(8)

    const map = await page.getByRole('region', { name: 'Карта выездов за день' }).boundingBox()
    const legend = await page.getByText('Выездов за день', { exact: true }).boundingBox()
    expect(map).not.toBeNull()
    expect(legend).not.toBeNull()
    expect(legend!.y).toBeGreaterThanOrEqual(map!.y + map!.height)

    await page.screenshot({ path: 'e2e/screenshots/visits-map-phone.png', fullPage: true })
  })
})
