import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ScraperPage } from './scraper-page'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const completedTask = {
  id: 1,
  hotWord: 'bishkek',
  status: 'completed',
  totalVideos: 2,
  processedVideos: 2,
  progress: 100,
  platform: 'instagram',
  error: null,
  lastRunAt: '2026-07-20T10:00:00.000Z',
  createdAt: '2026-07-20T10:00:00.000Z',
  updatedAt: '2026-07-20T10:00:00.000Z',
}

const video = (over: Record<string, unknown>) => ({
  id: 1,
  taskId: 1,
  videoId: 'v1',
  shortcode: 'ABC',
  previewUrl: null,
  author: 'creator',
  description: 'reel',
  url: 'https://www.instagram.com/reel/ABC/',
  publishedAt: '2026-07-19T10:00:00.000Z',
  views: '900000',
  likes: '50000',
  comments: '1200',
  viralScore: 8000,
  isViral: true,
  isAd: false,
  isKyrgyzstan: true,
  createdAt: '2026-07-20T10:00:00.000Z',
  ...over,
})

function stubFetch(role: 'admin' | 'user', tasks: unknown[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/auth/me'))
        return jsonResponse({ id: 9, username: 'u', role })
      if (url.endsWith('/scraper/tasks')) return jsonResponse(tasks)
      if (/\/scraper\/tasks\/\d+$/.test(url)) return jsonResponse(completedTask)
      if (url.includes('/scraper/videos'))
        return jsonResponse([
          video({ id: 1, author: 'topcreator', viralScore: 9000 }),
          video({ id: 2, author: 'second', viralScore: 3000 }),
        ])
      return jsonResponse({}, 404)
    }),
  )
}

describe('ScraperPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the create form and the completed task videos for an admin', async () => {
    stubFetch('admin', [completedTask])
    renderWithProviders(<ScraperPage />)

    expect(
      await screen.findByRole('button', { name: /Найти виральные видео/ }),
    ).toBeInTheDocument()
    expect(await screen.findByText('@topcreator')).toBeInTheDocument()
    expect(screen.getByText('@second')).toBeInTheDocument()
  })

  it('hides the create form for a non-admin and prompts when there are no tasks', async () => {
    stubFetch('user', [])
    renderWithProviders(<ScraperPage />)

    expect(
      await screen.findByText(/Запустите сбор по хештегу/),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Найти виральные видео/ }),
    ).not.toBeInTheDocument()
  })
})
